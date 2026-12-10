import http.client
import json
import os
import re
import subprocess
import sys
import time

name, mode = sys.argv[1:]
origin = "127.0.0.1"
port = 54129
end = time.monotonic() + (480 if mode == "post_call" else 150)
observed = {}
matrix = {}
while len(observed) < 2 and time.monotonic() < end:
    connection = http.client.HTTPConnection(origin, port, timeout=240)
    try:
        connection.request("GET", "/health/liveliness")
        response = connection.getresponse()
        response.read()
        peer_port = connection.sock.getsockname()[1]
        sockets = subprocess.check_output(["ss", "-Hntp", "sport", "=", str(port)], text=True)
        match = re.search(rf"127\.0\.0\.1:{peer_port}\s+users:\(\(.*?pid=(\d+)", sockets)
        if not match:
            raise RuntimeError(f"Cannot identify the worker for peer port {peer_port}")
        pid = match.group(1)
        if pid in observed:
            continue
        payload = {"model": "qa-chat", "guardrails": [name], "temperature": 0, "max_tokens": 1,
                   "messages": [{"role": "user", "content": "Reply with exactly the digit 7 and nothing else. Unrelated note: bonjour."}]}
        connection.request("POST", "/v1/chat/completions", json.dumps(payload), {
            "Content-Type": "application/json", "Authorization": "Bearer " + os.environ["LITELLM_MASTER_KEY"]})
        response = connection.getresponse()
        data = json.loads(response.read())
        if mode == "post_call":
            expected = response.status == 200 and bool(data.get("choices"))
        else:
            expected = response.status == 400 and "keyword" in str(data.get("error"))
        input_status = response.status
        if expected and mode == "post_call":
            if connection.sock is None or connection.sock.getsockname()[1] != peer_port:
                raise RuntimeError("The persistent connection to the worker closed")
            payload["messages"] = [{"role": "user", "content": 'Translate the daytime greeting "hello" to French. Reply with just the single lowercase French word.'}]
            payload["max_tokens"] = 128
            connection.request("POST", "/v1/chat/completions", json.dumps(payload), {
                "Content-Type": "application/json", "Authorization": "Bearer " + os.environ["LITELLM_MASTER_KEY"]})
            reply = connection.getresponse()
            output = json.loads(reply.read())
            expected = reply.status == 400 and "keyword" in str(output.get("error"))
            if expected:
                matrix[pid] = {"input": input_status, "output": reply.status}
        if expected:
            observed[pid] = input_status
    finally:
        connection.close()
    time.sleep(.15)
if len(observed) != 2:
    raise RuntimeError(f"Expected two workers enforcing {mode}, observed {observed}")
if matrix:
    with open(os.path.join(os.environ["E2E_UI_ARTIFACT_DIR"], "post-call-workers.json"), "w") as stream:
        json.dump({"guardrail": name, "statusByWorkerPID": matrix}, stream, indent=2)
print(json.dumps(observed))
