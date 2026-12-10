# 일반 Guardrail 모드 편집 작업 목록

[구현 계획](plan.md)의 순서에 따라 진행한다. 대시보드 파일명은 `litellm/ui/litellm-dashboard/src/app/(dashboard)/guardrails/_components` 기준이다. 테스트 이름과 오류 검증 문구는 저장소 규칙에 따라 영어로 작성한다.

### 1. 제공자별 선택과 모드 직렬화

- [x] `guardrail_info_helpers.tsx`에서 실제 제공자 ID로 지원 모드를 조회하도록 한다. 생성 화면은 기존 선택 키를 ID로 변환하고, 수정 화면은 저장된 ID를 사용한다. 생성 화면의 기존 기본 동작을 보존한다.
- [x] `guardrailInfoMapper.ts`에서 일반 모드만 편집용 값으로 읽고, 변경된 경우에만 직렬화한다. 태그 객체나 변경하지 않은 이전 값은 PATCH에 넣지 않는다. 폼에 연결되지 않은 제공자 값과 사용자가 명시적으로 지운 값을 구별한다.
- [x] `guardrail_info_helpers.test.tsx`와 새 `guardrailInfoMapper.test.ts`로 단일·복수 전환, 순서만 달라진 선택, 이름과 모드 동시 변경, 태그형 이름 변경을 확인한다. 중첩 설정이 있는 모드 단독 PATCH의 전체 본문과 명시적인 필드 삭제도 검증한다. 기존 `tuning: null` 테스트는 실제 저장 의미가 바뀌는 범위에서 기대값을 고친다.

### 2. 수정 화면에서 모드 선택

- [x] 1단계의 조회와 직렬화를 `guardrail_info.tsx`에 연결한다. 기존 `MultiSelect`, 필드 라벨과 설명을 생성 화면과 공유한다. `GuardrailsPanel.tsx`에서 모드 편집 권한을 구분하고, 보기 권한을 유지한다.
- [x] `guardrailInfoSchema.ts`에서 사용자가 변경한 일반 모드에 한해 빈 선택과 미지원 값을 검증한다. Tool Permission의 제공자 필드 검증이 조기 종료되기 전에 공통 모드 검증을 수행한다. 고정값, 태그형, 메타데이터 조회 실패 때도 다른 항목을 저장할 수 있어야 한다.
- [x] 새 `guardrail_info.integration.test.tsx`에서 제한된 옵션, 빈 선택, 메타데이터의 지연이나 실패, 명시적 저장, 취소 후 재진입을 확인한다. 취소한 모드와 그에 딸린 범위 선택이 다음 저장에 섞이지 않게 한다. 늦게 도착한 제공자 정보는 현재 선택을 덮어쓰지 않아야 한다. 기존 다른 필드의 취소 동작은 해당 테스트와 대조한다.

**중간 확인** 편집 가능한 관리자와 읽기 전용 뷰어, DB 일반 유형과 Custom Code 또는 파일 기반 유형을 구분한다. 같은 선택을 다시 저장하면 PATCH가 없고, 태그형에서 다른 필드를 저장하면 `mode`가 없다.

### 3. 스트리밍과 로깅 설정 및 저장 오류

- [x] 2단계의 모드 초안을 `StreamScopeFormField`와 `LoggingOnlyScopeField`에 연결한다. `guardrailInfoMapper.ts`에서 실제로 수정한 범위만 보내고, 로깅 모드를 제거하면 숨겨진 로깅 값을 생략한다. 태그형의 기존 로깅 표시에는 저장된 원본 모드를 사용한다.
- [x] `src/components/networking.tsx`의 `updateGuardrailCall`에서 `422`의 구체적인 이유를 기존 `unwrapProxyErrorMessage`로 전달한다. `guardrail_info.tsx`에서 이유를 한 번 표시하고 폼 입력을 유지한다. 다른 상태 코드의 기존 처리와 호출자 계약을 지킨다.
- [x] 공통 `streaming` 상속, 모드별 값과 빠진 항목의 `both`, 직접 수정한 범위, `logging_only` 추가·제거, `422` 후 수정하여 재저장하는 흐름을 테스트한다.

### 4. 브라우저와 실제 프록시 검증

- [x] 3단계까지 적용한 뒤 `tests/e2e/ui/tests/guardrails/guardrailsAndPoliciesForms.spec.ts`에 같은 ID의 모드만 바꾸는 사례를 추가한다. 저장 본문과 새로고침 후 선택값을 모두 확인한다.
- [x] [검증 방법](plan.md#검증-방법)의 Vitest, 타입 검사, 대시보드 빌드, Playwright와 저장소 루트의 `make check`를 실행한다. 실제 프록시에서 변경 전후 입력·출력별 검사와 거부 뒤 기존 동작을 비교한다.
- [x] 실제 실행에 쓴 브랜치 기준점, 환경 변수 이름, 전용 Redis와 워커 구성, 대시보드 URL, 클릭 경로, 요청 결과와 전후 스크린샷을 기록한다.

**완료 기준** 허용된 모드가 같은 Guardrail에 저장되고 실행 시점이 달라진다. 태그 기반 규칙과 사용자가 건드리지 않은 설정은 보존되며, 잘못된 변경은 사용자가 고칠 수 있는 이유와 함께 거부된다.

[검증 결과](guardrail-mode-qa/README.md)에 실제 PATCH, 워커별 요청 결과, 그리고 전후 화면을 기록했다.
