# 일반 Guardrail의 실행 모드 편집 계획

프록시 관리자가 DB에 저장한 일반 Guardrail을 다시 만들지 않고 `Settings`의 `Edit Settings`에서 실행 시점을 바꿀 수 있게 한다. 같은 ID로 저장하고, 모드만 바꾼 요청에는 `litellm_params.mode`만 보낸다. 태그별 모드는 현재 설정을 읽기 전용으로 표시한다. 구현 순서와 작업별 완료 기준은 [작업 목록](todo.md)에 있다.

## 공식 소스에서 확인한 동작

2026년 12월 9일 공식 기본 브랜치 `main`의 [48d5b6b](https://github.com/BerriAI/litellm/commit/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5)를 기준으로 확인했다. 계획 문서는 개인 포크에서 관리한다. 구현 브랜치는 구현 시작 시 `python3 litellm/scripts/default_branch.py --branch`로 확인한 공식 기본 브랜치에서 만든다.

| 경로 | 현재 동작과 변경에 미치는 영향 |
|---|---|
| 생성 화면 | `MultiSelect`에 제공자별 선택지를 표시한다. 조회 함수의 입력은 `ToolPermission` 같은 생성 폼의 키이고, DB의 값은 `tool_permission`이다. 수정 화면이 저장된 ID를 그대로 이 함수에 넘기면 전역 목록이 나온다. [생성 화면](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/add_guardrail_form.tsx#L626-L646) · [조회 함수](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/guardrail_info_helpers.tsx#L243-L254) |
| 수정 화면 | 폼 초기값과 PATCH를 만드는 매퍼에 편집 가능한 `mode`가 없다. 화면은 스트리밍 범위와 로깅 옵션을 그릴 때 저장된 모드를 읽는다. 초기화 효과는 제공자 정보가 늦게 와도 다시 실행되고, 취소한 다른 필드의 초안이 재진입 때 남는 동작은 테스트에 기록돼 있다. [매퍼](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/guardrailInfoMapper.ts#L27-L89) · [초기화](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/guardrail_info.tsx#L216-L243) · [연동 필드](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/guardrail_info.tsx#L590-L620) · [취소 테스트](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/guardrail_info.characterization.test.tsx#L400-L412) |
| 설정 출처와 권한 | DB의 Custom Code는 `Edit Code`로 열리고 파일 기반 설정은 읽기 전용이다. 설정 탭의 `isAdminRole`은 Admin Viewer도 포함하지만, PATCH는 `PROXY_ADMIN`을 요구한다. 새 선택기의 쓰기 권한에는 `isProxyAdminRole`을 쓸 수 있다. [편집 경로](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/GuardrailSettingsActions.tsx#L25-L40) · [권한 전달](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/GuardrailsPanel.tsx#L160-L170) · [역할 판별](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/utils/roles.ts#L13-L37) · [서버 권한](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/proxy/guardrails/guardrail_endpoints.py#L1432-L1444) |
| 저장과 오류 | `updateGuardrailCall`은 이미 `PATCH /guardrails/{id}`를 호출한다. 서버는 전달된 필드만 병합하고 구성 오류를 `422`로 돌려준다. 클라이언트 함수와 화면은 각각 일반 오류 문구로 바꿔서 현재 사용자는 검증 이유를 볼 수 없다. [클라이언트](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/components/networking.tsx#L5858-L5891) · [화면](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/guardrail_info.tsx#L300-L316) · [서버의 병합](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/proxy/guardrails/guardrail_endpoints.py#L1460-L1506) · [재초기화와 롤백](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/proxy/guardrails/guardrail_endpoints.py#L1532-L1569) |
| 다른 필드의 손실 가능성 | 제공자 설정을 순회하는 매퍼가 폼에 연결되지 않은 중첩 필드를 `null`로 보낼 수 있다. 기존 테스트의 `tuning`이 이 경우다. 모드만 바꾼 PATCH의 **전체 본문**을 비교해야 이 문제를 잡는다. [필드 비교](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/guardrailInfoMapper.ts#L195-L214) · [기존 사례](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/guardrail_info.characterization.test.tsx#L330-L346) |

## 선택지와 저장 규칙

| 저장 상태 또는 서버 응답 | 수정 화면의 동작 |
|---|---|
| 문자열 또는 문자열 배열 | 현재 선택을 채운다. 사용자가 변경하면 지원되는 모드를 하나 이상 요구한다. 새 선택이 하나면 문자열, 여러 개면 배열로 전송한다. 선택 집합이 같으면 원래 값이 문자열인지 배열인지, 항목 순서가 어떻게 보이는지에 관계없이 `mode`를 생략한다. |
| 제공자별 목록이 있음 | 저장된 제공자 ID로 `supported_modes_by_provider`를 조회한다. 선택지가 하나이고 현재 값과 같으면 고정값으로 표시한다. 예를 들어 MCP JWT Signer는 단일 요소 배열도 거부하므로 다른 설정을 저장할 때 모드를 다시 보내지 않는다. [서버 목록](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/proxy/guardrails/guardrail_endpoints.py#L1692-L1754) · [JWT Signer 제약](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/proxy/guardrails/guardrail_hooks/mcp_jwt_signer/__init__.py#L15-L25) |
| 제공자별 항목이 없거나 조회가 실패함 | 응답은 정상이고 제공자 항목만 없으면 기존 규약대로 서버의 `supported_modes`를 쓰고 최종 검증을 서버에 맡긴다. 명시적으로 빈 목록이면 선택지를 제공하지 않는다. 설정을 불러오는 중이거나 실패하면 기존 값을 보여주고 모드만 잠근다. [서버의 기본 규약](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/integrations/custom_guardrail.py#L909-L918) |
| 태그 객체 또는 이전 버전의 값 | 태그 객체는 기존 태그형 표시를 사용하고 PATCH에서 생략한다. 기존의 알 수 없는 문자열은 화면을 열 때 제거하지 않는다. 사용자가 지원되는 선택으로 명시적으로 교체할 때만 저장한다. 값이 없거나 읽을 수 없는 경우에도 다른 설정 저장을 막지 않는다. [서버 타입](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/types/guardrails.py#L1429-L1432) · [기존 표시](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/guardrail_info_helpers.tsx#L232-L241) |

예를 들어 Tool Permission에서 입력 검사만 하던 설정을 출력 검사만 하도록 바꾸면, 같은 Guardrail의 PATCH 본문은 다음과 같다.

```json
{"litellm_params":{"mode":"post_call"}}
```

스트리밍과 로깅 컨트롤은 편집 중인 모드를 기준으로 표시한다. 새로 선택한 모드의 `stream_scope`는 저장된 공통값을 상속한다. 저장값이 모드별 객체이면 해당 모드의 값을 사용하고, 항목이 없으면 `both`를 표시한다. 모드만 수정할 때는 `stream_scope`를 보내지 않는다. 사용자가 범위도 바꾸면 해당 변경을 함께 저장하고 다른 모드에 저장된 범위도 보존한다. [스트리밍 범위 계산](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/guardrail_info_helpers.tsx#L414-L438) · [기존 범위와의 비교](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/src/app/%28dashboard%29/guardrails/_components/guardrail_info_helpers.tsx#L455-L483)

마지막 `logging_only`를 제거하면 로깅 전용 옵션도 숨긴다. 저장 요청에서 이 옵션을 생략하면 서버가 이전 값을 정리한다. `logging_only`를 추가할 때는 제공자별 입력·출력 범위 지원 여부를 적용한다. `scan_tool_descriptions_as_text`처럼 기존 입력 검사를 요구하는 옵션과 충돌하면 서버의 거부 사유를 표시하고 초안을 유지한다. [로깅 옵션 정리](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/proxy/guardrails/guardrail_endpoints.py#L1481-L1506) · [입력 검사 제약](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/proxy/guardrails/guardrail_registry.py#L722-L739)

## 검증 방법

매퍼 단위 테스트는 실제 변경된 값만 비교한다. 폼 통합 테스트는 실제 선택기를 조작하고 네트워크 경계에서 PATCH를 확인한다. 고정 모드, 태그형, 취소, 조회 실패, `422`를 포함한다. 기존 생성 폼의 선택지와 별도 Custom Code 경로도 회귀를 확인한다. 아래는 구현 후 대시보드 디렉터리 `litellm/ui/litellm-dashboard`에서 실행할 명령이다. `guardrailInfoMapper.test.ts`와 `guardrail_info.integration.test.tsx`는 추가할 테스트다. [대시보드 테스트 규칙](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/ui/litellm-dashboard/AGENTS.md)

```powershell
$guardrailTests = 'src/app/(dashboard)/guardrails/_components'
npx vitest run "$guardrailTests/guardrailInfoMapper.test.ts" "$guardrailTests/guardrail_info_helpers.test.tsx" "$guardrailTests/guardrail_info.integration.test.tsx" "$guardrailTests/guardrail_info.characterization.test.tsx" "$guardrailTests/guardrail_info.test.tsx" "$guardrailTests/add_guardrail_form.test.tsx"
npm run typecheck
npm run build
```

브라우저 검증은 `tests/e2e/ui`에서 `npm run e2e -- tests/guardrails/guardrailsAndPoliciesForms.spec.ts --project=chromium`을 실행한다. 기존 이름 수정 사례 옆에 모드만 수정하는 사례를 추가한다. 구현 전후 같은 구성으로 관리자 화면과 실제 모델 요청을 확인하고 다음 표를 채운다. [기존 Playwright 흐름](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/tests/e2e/ui/tests/guardrails/guardrailsAndPoliciesForms.spec.ts#L109-L142)

| 확인할 동작 | 기대 결과 |
|---|---|
| 변경 전 화면 | DB 기반 Content Filter의 현재 `pre_call`은 보이고 `Edit Settings`에서 실행 모드를 변경할 수 없다. |
| 변경 후 저장과 조회 | 동일 ID에서 `post_call`을 선택해 저장하면 PATCH 본문에는 `litellm_params.mode`만 있다. 새로고침 뒤에도 `post_call`이 표시된다. |
| 실제 요청 | 같은 Guardrail과 테스트용 키워드로 입력에만 키워드가 있는 요청, 출력에만 있는 요청, 둘 다 없는 요청을 보낸다. `pre_call`과 `post_call`에서 차단되는 요청이 바뀌며 정상 대조군은 통과한다. |
| 거부된 변경 | 입력 검사가 필요한 옵션을 켠 상태에서 충돌하는 모드를 저장하면 `422` 이유가 보인다. 다시 조회한 값과 후속 요청의 동작이 기존 설정과 일치한다. [기존 서버 회귀 테스트](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/tests/unit/proxy/guardrails/test_guardrail_endpoints.py#L1708-L1742) |

실제 프록시 검증은 `litellm/proxy/dev_config.yaml` 사본의 `router_settings`와 `general_settings.coordination_redis`가 같은 전용 Redis를 쓰도록 한다. 저장한 워커와 다른 워커가 동기화된 뒤 동일한 동작을 확인한다. 기본 실행에서 `--reload`가 워커 수를 무시한다는 메시지가 나오면 저장소 규칙에 따라 그 사실과 사용한 워커 수를 기록한다. 구현 전후 커밋, 클릭 경로, 스크린샷, 요청과 실제 결과를 PR의 증거로 남긴다. [저장소의 검증 기준](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/AGENTS.md#L43-L47) · [워커별 동기화](https://github.com/BerriAI/litellm/blob/48d5b6bdcca53a4c0b7016ad797b0bcbcb8bfbd5/litellm/proxy/proxy_server.py#L9683-L9706)

이 계획의 근거는 공식 코드와 기존 테스트 내용이다. 위 표는 구현 단계의 합격 기준이다.
