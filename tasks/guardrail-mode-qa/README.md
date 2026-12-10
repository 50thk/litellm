# Guardrail 실행 모드 검증

비교 기준은 공식 `main`과 구현 브랜치의 공통 커밋 `e6c0bef313589bf2e93fb58561908ea81caef38b`이다. 변경 후에는 `f382db099b90ba74a56ed91396bccc7920f3beea`에서 빌드한 대시보드를 사용했다. 같은 프록시에 두 빌드를 차례로 올리고, 각 실행에서 서버가 반환한 Guardrails 페이지의 SHA-256이 해당 빌드 파일과 같은지 확인했다.

## 화면과 요청

프록시 관리자로 `http://127.0.0.1:54129/ui/guardrails`에서 DB에 저장한 Content Filter를 열었다. 변경 전 `Settings > Edit Settings`에서는 이름과 검사 범위를 편집할 수 있었다. 변경 후 같은 화면에서 기존 모드를 지우고 `post_call`을 선택한 뒤 `Save Changes`를 눌렀다. 서버가 받은 전체 본문은 `{"litellm_params":{"mode":"post_call"}}`이었다. 새로고침한 Overview에서 같은 ID, 차단 키워드, 그리고 새 모드를 확인했다. [변경 전 편집 화면](before-edit.png) · [변경 후 편집 화면](after-edit.png) · [새로고침 뒤의 Overview](after-reload.png)

아래는 같은 Content Filter에 대해 실제 SmolLM3로 `POST /v1/chat/completions`를 호출한 HTTP 상태다. 출력 검사에서는 입력에 키워드를 쓰지 않고 모델에 프랑스어 인사말을 요청했다. 변경 전 출력 검사 대조군에서는 응답에 실제로 `bonjour`가 들어 있는지도 확인했다.

| 요청 | `pre_call` | `post_call` |
| --- | --- | --- |
| 입력에만 `bonjour` | 400 | 200 |
| 출력에만 `bonjour` | 200 | 400 |
| 양쪽 모두 키워드 없음 | 200 | 200 |

두 워커(PID 43497, 43498) 모두 입력에만 키워드가 있는 요청은 200으로 받았고, 출력에만 키워드가 있는 요청은 400으로 차단했다. 두 번째 요청은 각 PID에서 첫 번째 요청과 같은 HTTP 연결로 보냈다. [변경 전 요청 기록](before-results.json) · [변경 후 요청 기록](after-results.json) · [워커별 응답](post-call-workers.json)

Presidio에서는 `EMAIL_ADDRESS`를 차단하고 `scan_tool_descriptions_as_text`를 켰다. 출력 검사만 선택하면 422가 반환되고 화면에 거부 사유가 한 번 표시됐다. 다시 조회한 값은 입력 검사였고, 이메일이 있는 입력은 400, 정상 입력은 200이었다. 그 상태에서 편집 화면에 입력 검사를 다시 추가하자 두 모드가 같은 ID에 저장됐다. [거부 사유가 표시된 화면](after-rejection.png)

## 재현 환경

PostgreSQL 16.16은 포트 57392, Redis 7.4.2는 56392에서 동작했다. 라우터와 `general_settings.coordination_redis`가 같은 전용 Redis를 사용했다. Ollama 0.12.11은 포트 51434에서 SmolLM3 3B Q4_K_M을 `smollm3-guardrail`로 제공했다. 모드 충돌 사례에는 실제 Presidio Analyzer와 Anonymizer 2.2.362를 각각 포트 52501과 52502에서 사용했다. [프록시 설정](guardrail-qa.yaml) · [검증에 쓴 모델 파일](https://huggingface.co/ggml-org/SmolLM3-3B-GGUF/blob/4965cb60b150737b68a0408c36aeefb65078f894/SmolLM3-Q4_K_M.gguf)

프록시에서는 `DATABASE_URL`, `LITELLM_MASTER_KEY`, `QA_REDIS_PASSWORD`를 설정하고 `LITELLM_LOCAL_MODEL_COST_MAP=True`를 사용했다. 브라우저에서는 `E2E_UI_BASE_URL`과 `PROXY_BASE_URL`을 `http://127.0.0.1:54129`로, `SERVER_ROOT_PATH`를 빈 문자열로, `E2E_UI_ARTIFACT_DIR`를 쓰기 가능한 출력 폴더로 설정했다. Node.js는 24.19.0이었다. Ubuntu 26.04에서 저장소의 Chromium 빌드를 실행할 때는 `PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64`를 지정했다.

각 커밋에서 `litellm/ui/litellm-dashboard`의 `npm run build`로 만든 `out`을 프록시의 `litellm/proxy/_experimental/out`으로 복사했다. 아래에서 `$qa`는 임시 검증 디렉터리다. 프록시는 저장소 루트에서 실행했다.

```bash
python litellm/proxy/proxy_cli.py --config "$qa/guardrail-qa.yaml" --num_workers 2 --detailed_debug --reload --use_v2_migration_resolver --host 127.0.0.1 --port 54129 2>&1 | tee "$qa/final-live-proxy.log"
```

브라우저 스크립트와 워커 스크립트를 같은 디렉터리에 놓고, 그 디렉터리에서 저장소의 `tests/e2e/ui/node_modules`를 사용할 수 있게 했다. 브라우저 스크립트는 각 실행에 필요한 Guardrail을 만들고 끝나면 정리한다. 워커 스크립트는 리눅스의 `ss -Hntp`로 HTTP 연결을 처리한 PID를 확인한다. [브라우저 및 모델 요청](mode-proof.cjs) · [워커별 검사](workers-proof.py)

```bash
node mode-proof.cjs before
node mode-proof.cjs after
```

저장소의 Chromium 스위트는 전용 데이터베이스에 `tests/e2e/ui/fixtures/seed.sql`을 적용한 뒤 `tests/e2e/ui`에서 실행했다.

```bash
npm run e2e -- tests/guardrails/guardrailsAndPoliciesForms.spec.ts --project=chromium --workers=1 --reporter=line
```

## 자동 검사

대시보드 Vitest 11개 파일에서 139개 테스트가 통과했다. 대시보드 타입 검사와 프로덕션 빌드도 통과했다. Chromium 폼 스위트는 모드 수정, 이름 수정, Custom Code, 정책 파이프라인 네 사례가 모두 통과했다. 최종 커밋 `2c0930490bc`에서 저장소의 `make check`도 통과했다. 이 커밋은 매퍼 테스트의 입력 객체에 이름을 붙였고 해당 테스트 5개를 다시 실행했다.
