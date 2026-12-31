# Y3 VTOL — Transition 탭 M3 모터 / 전환 옵션 작업지시서

> 대상: 코딩 AI. 이 문서만 보고 순서대로 구현할 수 있도록 작성됨.
> **펌웨어와 컨피규레이터를 함께 작업한다.** 먼저 펌웨어(Part A)에서 CLI 파라미터와 동작을 만들고, 그 CLI 계약(§0.3)에 맞춰 컨피규레이터(Part B)를 만든다.
> - 펌웨어 저장소: `/home/betaflight/y3vtol` (Betaflight 4.5.4 기반 개조, F405 전용 빌드)
> - 컨피규레이터: `/home/betaflight/configurator` (Vue 3 + `<script setup>` + Nuxt UI v4 + Tailwind v4, Pinia). `AGENTS.md` 규칙 준수.
> 근거 문서(`/home/betaflight/y3vtol`): `Y3_VTOL_비행제어_및_믹싱_설계서.md` (§4.2, §5.2, §7.3 — 가장 중요), `y3vtol_design.md`, `y3vtol-mixing-plan.md`, `process.md`.

---

## 0. 배경 및 현재 상태

### 0.1 Transition 탭 (현재)
- 탭: `src/components/tabs/TransitionTuningTab.vue` (탭 이름 `transition_tuning`).
- 설정 정의: `src/js/transitionSettings.js` — `TRANSITION_SETTINGS` 배열(`key`, `name`(CLI), `min`, `max`), `TRANSITION_DEFAULTS`, `parseTransitionValue`, `parseTransitionParams`, `buildTransitionSetCommands`, `hasCliError`.
- 전송: **MSP 없음.** `useMspCliSession`의 `send("get <name>")` / `send("set <name> = <v>")`, 저장은 `saveAndReconnect()` (EEPROM 저장 + FC 재부팅).
- 현재 5개 파라미터(펌웨어 `settings.c` / `PG_VTOL_CONFIG`에 **이미 존재**):

| key | CLI 이름 | 범위 | 의미 |
|---|---|---|---|
| mc2fwDelay | `vtol_mc2fw_delay_ms` | 0–2000 | 트리콥터→비행기: 틸트 서보 이동 전 대기 |
| fw2mcDelay | `vtol_fw2mc_delay_ms` | 0–2000 | 비행기→트리콥터: 대기 |
| mc2fwTilt | `vtol_mc2fw_tilt_ms` | 0–3000 | 틸트 서보 선형 이동 시간 |
| fw2mcTilt | `vtol_fw2mc_tilt_ms` | 0–3000 | 〃 (반대 방향) |
| mc2fwMotorDelay | `vtol_mc2fw_motor_delay_ms` | 0–5000 | 전환 후 M3 유지(Hold) 시간 |

- UI: 2열 그리드(MC→FW / FW→MC) 두 `UiBox`, 각 행은 `SettingRow` + `UInputNumber`. 번역 키는 `locales/en/messages.json`의 `transitionTuning*`.
- 테스트: `test/js/transitionSettings.test.js`.

### 0.2 설계서가 요구하는 추가 항목
**전환 옵션 (신규)**
- `vtol_mc2fw_motor_fade_ms` — Hold 종료 후 M3 출력을 0으로 서서히 줄이는 시간. 기본 800, 범위 0–3000 (설계서 §7.3-2).

**M3 꼬리 모터 세팅 (신규, 설계서 §5.2 / §7.3-1)**

| key(제안) | CLI 이름 | 기본값 | 단위 | 의미 |
|---|---|---|---|---|
| tailFf | `vtol_tail_ff` | 20 | % | M3 쓰로틀 피드포워드 K_ff |
| tailIdle | `vtol_tail_idle` | 6 | % | 호버 중 M3 최소 아이들 |
| tailMax | `vtol_tail_max` | 100 | % | M3 최대 출력 상한 |
| levelPitch | `vtol_level_pitch` | 0 | 0.1° | 동체 목표 피치 수평 기준 오프셋 |
| tiltFbLimit | `vtol_tilt_fb_limit` | 20 | ° | 전후 틸트 최대각 |
| tiltYawLimit | `vtol_tilt_yaw_limit` | 10 | ° | Yaw 차동 틸트 최대각 |
| pospholdTiltGain | `vtol_poshold_tilt_gain` | 115 | % | PosHold 전후 가속 스케일 |
| tailTorqueFf | `vtol_tail_torque_ff` | 0 | % | M3 반토크 Yaw 서보 보상 K_τ |
| tiltPitchFf | `vtol_tilt_pitch_ff` | 0 | % | 틸트 δx에 따른 M3 피치 보상 K_h |

(트림 `vtol_trim_roll`, `vtol_trim_tilt`는 비행 중 자동 갱신되는 값이므로 **이번 범위 제외**. 설계서 §7.3-3 별도 작업.)

### 0.3 펌웨어 ↔ 컨피규레이터 계약 (CLI)
- 전송은 CLI(`get`/`set`/`save`)만 사용한다. 신규 MSP 코드는 추가하지 않는다.
- 모든 `vtol_*`는 `PG_VTOL_CONFIG` 소속 `MASTER_VALUE`(PID/VTOL 프로파일 공통).
- 위 표의 CLI 이름·범위·기본값이 **계약**이다. 펌웨어에서 바꾸면 컨피규레이터 표도 같이 바꾼다.
- **동작이 구현되지 않은 파라미터는 CLI에 노출하지 않는다** (UI에만 있고 효과 없는 옵션 금지). 그래서 아래 펌웨어 단계 F1~F3 중 완료된 그룹만 컨피규레이터에 노출한다.

---

## 1. 확정 필요한 사용자 선택사항 (작업 시작 전 확인, 기본값 = 권장)

| # | 질문 | 권장 기본값 |
|---|---|---|
| Q0 | 펌웨어 범위 | F1+F2 먼저, F3(틸트 그룹)는 별도 작업으로 분리 (권장) / 전부 한 번에 |
| Q1 | 신규 파라미터를 펌웨어가 아직 지원하지 않을 때 | 해당 행/그룹만 숨기거나 비활성 + 안내문. 기존 5개는 정상 동작 |
| Q2 | M3 / 틸트 그룹 위치 | 같은 Transition 탭 안에 `UiBox` 섹션 추가 (별도 탭 X) |
| Q3 | 저장 방식 | 기존과 동일: CLI `set` 후 `save` + 재연결 (FC 재부팅). 라이브 적용 없음 |
| Q4 | 안전 경고 | M3 그룹 상단에 "프롭 제거 후 벤치 확인" 경고 `UiBox type="warning"` |
| Q5 | `vtol_level_pitch` 단위 표시 | 0.1° 원시값 입력 대신 `°` 표시(×0.1)로 변환 UI (내부는 원시 정수) |
| Q6 | 번역 | `locales/en/messages.json`에만 추가 (다른 로케일 수정 금지 — Crowdin) |

---

## 2. 작업 순서

### 현재 펌웨어 상태 (조사 결과)
- `src/main/flight/vtol.h`: `vtolConfig_t`에 `mc2fw_delay_ms`, `fw2mc_delay_ms`, `mc2fw_tilt_ms`, `fw2mc_tilt_ms`, `mc2fw_motor_delay_ms` 5개뿐. `PG_REGISTER_WITH_RESET_TEMPLATE(vtolConfig_t, vtolConfig, PG_VTOL_CONFIG, 1)`, 기본값 전부 0.
- `src/main/flight/vtol.c`(141줄): `vtolNotifyTransitionStart`, `vtolApplyTiltServoTransition`, `vtolIsTiltTransitionActive`, `vtolIsMc2FwMotorDelayActive`. M3 Hold가 끝나면 즉시 컷오프(Fade 없음).
- `src/main/cli/settings.c` 1803행 부근 `// PG_VTOL_CONFIG` 블록에 5개 등록.
- `src/main/flight/mixer.c` `applyMixToMotors()` 하단: MC→FW 전환 중 `vtolIsMc2FwMotorDelayActive()`이면 `tailMix = scaledAxisPidPitch * 1.333333f; tailOutput = tailMix + throttle`로 M3를 구동하고, 아니면 `motor[2]`는 disarm 값. 트리콥터 M3는 현재 일반 `mmix`(+ `mixerTricopterMotorCorrection`) 경로.
- `src/main/flight/servos.h`: `INPUT_RESERVED_14`(구 Bird Flap)가 비어 있음 → `servos.c` 686행에서 저장된 규칙이 이 ID를 쓰면 무시.
- M3 독립 제어(`tail_ff` 등)와 틸트 보상은 **미구현**.

# Part A — 펌웨어 (`/home/betaflight/y3vtol`)

> 공통 규칙: 구조체 필드를 추가/변경하면 `PG_REGISTER_WITH_RESET_TEMPLATE`의 **버전 번호를 1→2로 올리고**(`vtol.c`), `PG_RESET_TEMPLATE`에 새 기본값을 모두 넣는다. 각 단계 후 F405 타겟 빌드가 통과해야 다음으로 넘어간다. 주석은 기존처럼 한국어 가능.
> 빌드 확인: `cd /home/betaflight/y3vtol && make TARGET=SOLOGOODF405WING` (또는 `FLYINGRCVTOLMINI`). 단위 테스트가 있는 영역(`src/test/unit/flight_mixer_unittest.cc.txt`)은 깨지지 않게 확인.

### Step F1 — M3 Fade-out (`vtol_mc2fw_motor_fade_ms`) *(필수, 가장 먼저)*
1. `vtol.h`: `vtolConfig_t`에 `uint16_t mc2fw_motor_fade_ms;` 추가. `PG_REGISTER` 버전 2.
2. `vtol.c`: 기본값 `.mc2fw_motor_fade_ms = 0`(기존 동작 유지; 설계서 권장 800은 튜닝 후 변경). 
3. `vtol.c/h`: `float vtolGetMc2FwTailGain(void)` 추가 — 0.0~1.0 반환.
   - Hold 구간(`motor_delay_ms`) 동안 1.0, 이후 `fade_ms` 동안 smoothstep(`x*x*(3-2x)`)으로 1→0, 이후 0 및 `motorTransitionActive=false`.
   - `vtolIsMc2FwMotorDelayActive()`는 "Hold 또는 Fade 진행 중"이면 true가 되도록 수정(또는 기존 함수 유지 + 새 함수 `vtolIsMc2FwMotorActive()`). `fade_ms==0`이면 기존 동작과 동일해야 함. 디스암/프로파일이 비행기가 아닐 때 즉시 종료 로직은 유지.
4. `mixer.c`: M3 Hold 블록에서 `tailOutput`을 `disarmMotorOutput`과 선형 보간하지 말고 **(계산된 출력 − 최소출력)에 gain을 곱해** 적용 (`motorOutputMin + (tailOutput-motorOutputMin)*gain`), 이후 기존 clamp 유지.
5. `settings.c`: `vtol_mc2fw_motor_fade_ms`, `VAR_UINT16 | MASTER_VALUE`, 범위 `{0, 3000}`.
6. 검증: 빌드, CLI `get/set/dump`에서 값 표시/저장, `fade_ms=0`에서 이전과 동작 동일.

### Step F2 — M3 독립 호버 제어 (`tail_ff`, `tail_idle`, `tail_max`, `level_pitch`)
설계서 §4.2 / `y3vtol_design.md` §3.2 기준.
1. `vtolConfig_t`에 추가: `uint8_t tail_ff; uint8_t tail_idle; uint8_t tail_max; int16_t level_pitch;` (단위: % / % / % / 0.1°). 기본값 `20 / 6 / 100 / 0`.
2. `settings.c` 등록: `vtol_tail_ff {0,100}`, `vtol_tail_idle {0,100}`, `vtol_tail_max {0,100}`, `vtol_level_pitch {-200,200}`. `tail_idle > tail_max`는 mixer 쪽에서 `idle = min(idle,max)`로 방어.
3. `mixer.c`: 트리콥터 모드(`!isFixedWing`/활성 VTOL 프로파일 = TRICOPTER)에서 M3를 일반 mmix 정규화에서 분리:
   - `M1, M2`만 `motorMixRange` 정규화(Roll ±1.0, Pitch 0).
   - `m3 = tail_ff·throttle + gate·pidPitch − K_h·δx`, 이후 `[tail_idle, tail_max]`로 **M3만 단독 clamp** (K_h는 F3 전까지 0).
   - 보호 로직 3가지(설계서 §4.2-2): ① 지상 게이트(쓰로틀 낮음 → M3=idle, I항 리셋) ② M3가 idle/max에 닿으면 Pitch I-term anti-windup ③ M3 포화가 M1/M2 정규화에 영향 주지 않게 분리.
4. `pid.c`: 트리콥터에서 `pidLevel(FD_PITCH)` 목표각을 `level_pitch`(×0.1°)로 고정.
5. 전환 Hold(F1)와의 관계: MC→FW Hold 중 M3 출력은 F1 로직이 우선. FW→MC 시에는 즉시 F2 로직 사용.
6. 검증: 빌드, 기본 `tail_ff` 변경이 M3 출력에만 반영되는지 확인, 모터 테스트/디스암 시 M3 정지, 프롭 제거 벤치 시험(설계서 §6 STEP 1~3).
> 이 단계는 비행 안전에 직결된다. 구현 후 반드시 코드 레벨 설명과 벤치 시험 절차를 사용자에게 보고하고, 실비행 시험은 사용자가 수행한다.

### Step F3 — 틸트 권한 / 보상 (`tilt_fb_limit`, `tilt_yaw_limit`, `poshold_tilt_gain`, `tail_torque_ff`, `tilt_pitch_ff`)
1. `vtolConfig_t`에 추가: `uint8_t tilt_fb_limit; uint8_t tilt_yaw_limit; uint8_t poshold_tilt_gain; uint8_t tail_torque_ff; uint8_t tilt_pitch_ff;` 기본값 `20 / 10 / 115 / 0 / 0`. `settings.c` 범위 제안: `tilt_fb_limit {0,45}`, `tilt_yaw_limit {0,45}`, `poshold_tilt_gain {50,200}`, `tail_torque_ff {0,100}`, `tilt_pitch_ff {0,100}`.
2. `servos.h`: `INPUT_RESERVED_14` → `INPUT_VTOL_TILT_PITCH`(δx)로 활성화, `servos.c` 686행 무시 분기 제거하고 입력 공급: 수동 시 `stickPitch`, PosHold 시 `-poshold_tilt_gain/100 · autopilotAngle[FD_PITCH]`, 각각 `±tilt_fb_limit`으로 clamp.
3. 트리콥터 Yaw 입력 δψ에 `+ tail_torque_ff · M3` 합산 후 `±tilt_yaw_limit` clamp.
4. M3 식의 `K_h·δx`에 `tilt_pitch_ff` 연결(F2의 자리표시자 대체).
5. 트리콥터 기본 `smix`(`servos.c` 163행 부근)를 Servo 1,2 = `VTOL Tilt Pitch` + `Stab Yaw` 4규칙으로 갱신.
6. 검증: 빌드, `smix` 입력 14 표시/저장, 기본값(0)에서 이전 동작과 호환.
> F3는 가장 크다. 시간상 분리가 필요하면 F1→F2까지 먼저 끝내고 F3는 별도 작업으로 넘겨도 된다. 이 경우 Part B에서는 **틸트 그룹을 구현하지 않는다**(§0.3 원칙).

### Step F4 — CLI/덤프/저장 호환
- `dump`/`diff all`에 신규 `vtol_*`가 나오는지 확인. 구 설정(PG 버전 1) EEPROM 로드 시 새 필드가 기본값으로 리셋되는지 확인(PG 버전 올림에 따른 정상 동작이며, 사용자에게 "구버전 vtol 설정은 기본값으로 초기화됨" 보고).
- `vtolConfig`를 가리키는 다른 코드(`grep -rn "vtolConfig" src/main`)가 컴파일되는지 확인.

### Step F5 — 펌웨어 빌드 및 산출물
- 두 타겟(`SOLOGOODF405WING`, `FLYINGRCVTOLMINI`) 빌드, 플래시/RAM 사용량 보고(여유 충분: 약 533KB / 98KB).
- 최종 CLI 파라미터 표(이름/범위/기본값)를 이 문서 §0.2에 반영해 컨피규레이터와 계약을 확정.

---

# Part B — 컨피규레이터 (`/home/betaflight/configurator`)
> 시작 조건: Part A의 해당 그룹(F1 / F2 / F3)이 빌드까지 통과해 CLI 이름·범위가 확정된 후. 구펌웨어 호환(Q1)은 유지한다.

### Step B1 — 설정 정의 확장 (`src/js/transitionSettings.js`)
1. `TRANSITION_SETTINGS` 항목에 `group`(`"transition"` | `"tail"` | `"tilt"`), `optional`(boolean), `unit`, `defaultValue`, `scale`(Q5용, 기본 1) 필드를 추가. 기존 5개는 `optional: false`, `group: "transition"`.
2. 0.2의 신규 파라미터를 위 표의 key/name/min/max/기본값으로 추가. 모두 `optional: true`.
   - `vtol_mc2fw_motor_fade_ms`: key `mc2fwMotorFade`, 0–3000, group `transition`.
   - 범위는 설계서 기준 임의 제안이므로 `// TODO: confirm with firmware settings.c` 주석을 남길 것. 제안 범위: ff/idle/max/gain/torque_ff/pitch_ff = 0–100(poshold_tilt_gain 은 50–200), tilt limits = 0–45, level_pitch = -200–200.
3. `TRANSITION_DEFAULTS`를 `defaultValue` 기반으로 생성.
4. JSDoc 타입(`@typedef TransitionSetting`, `@typedef TransitionParams`) 추가 (AGENTS: 손댄 레거시 JS는 JSDoc).
5. `parseTransitionParams` 수정:
   - **필수**(`optional:false`) 중 하나라도 없으면 기존처럼 `null` 반환.
   - **선택** 항목은 못 읽으면 `params`에 넣지 않고, 반환값에 `supported: Set<key>` 혹은 별도 함수 `parseSupportedKeys`로 지원 여부를 알림. (반환 형태를 바꿀 경우 호출부/테스트 동시 수정)
6. `buildTransitionSetCommands(params, supportedKeys)` — 지원되는 키만 `set` 명령 생성(미지원 항목에 `set` 보내면 `###ERROR`로 저장 전체 실패함).
7. 단위 변환 헬퍼(예: `toDisplay(setting, raw)`, `fromDisplay`)는 `scale` 기반. 필요 시만 추가.

### Step B2 — 탭 로직 수정 (`TransitionTuningTab.vue` `<script setup>`)
1. `loadData()`: 모든 설정에 `get <name>`을 보내되, **선택 항목의 `###ERROR` 응답은 예외로 던지지 않고** "미지원"으로 기록. 필수 항목 오류는 기존대로 throw.
2. 지원 키 집합을 `ref`/`reactive(Set)`로 보관 (`supportedKeys`). 템플릿에서 `v-if="supportedKeys.has('tailFf')"` 등으로 사용.
3. `snapshotParams`/`dirty`: 지원되는 키만 비교 대상에 포함.
4. `save()`: Step B1-6의 명령 빌더 사용. 순서/오류 처리/`saveAndReconnect()`는 기존 유지.
5. 입력 범위는 `TRANSITION_SETTINGS`의 `min/max`를 템플릿에 바인딩(하드코딩된 `:max="2000"` 제거 권장).
6. 반복되는 `SettingRow`+`UInputNumber` 마크업은 `v-for`로 그룹별 렌더링해도 됨 (행 단순화). 단, 번역 키는 setting별로 `label`/`help` 쌍을 유지.

### Step B3 — UI 추가 (템플릿)
기존 그리드 아래/옆에 섹션 추가. `UiBox`, `SettingRow`, `UInputNumber`만 사용, `<style scoped>` 신규 금지, 하드코딩 색 금지(테마 변수/Tailwind 토큰).
1. **MC→FW 박스**: `mc2fwMotorDelay` 바로 아래에 `mc2fwMotorFade` 행 추가 (설계서 §7.3-2).
2. **새 박스 "M3 꼬리 모터 (트리콥터 호버)"**: `tailFf`, `tailIdle`, `tailMax`, `levelPitch`. 상단에 Q4 경고. 보조 설명: M3는 일반 `mmix`가 아니라 독립 제어(`vtol_tail_ff` + Pitch PID)임.
3. **새 박스 "틸트 권한 및 보상"**: `tiltFbLimit`, `tiltYawLimit`, `pospholdTiltGain`, `tailTorqueFf`, `tiltPitchFf`.
4. 제약 표시: `tailIdle ≤ tailMax`가 아니면 입력 옆에 경고 문구 + 저장 버튼 비활성(`computed` validation).
5. 미지원(Q1) 시 해당 박스 안에 "이 펌웨어는 해당 옵션을 지원하지 않습니다" 안내(`transitionTuningOptionUnsupported`).
6. `transitionTuningNotice` 문구에 "M3 Hold 후 Fade로 서서히 정지" 내용을 반영해 갱신.

### Step B4 — 번역 (`locales/en/messages.json`만)
- 섹션 제목: `transitionTuningTailSection`, `transitionTuningTiltSection`, `transitionTuningTailWarning`, `transitionTuningOptionUnsupported`.
- 각 신규 파라미터마다 `transitionTuning<Name>` + `transitionTuning<Name>Help` (기존 패턴 `transitionTuningMc2fwMotorDelay` / `...Help` 참고). 도움말에는 단위·권장 튜닝법 포함 (예: tail_ff는 "호버 중 Pitch I-term 평균이 0 근처가 되도록").
- 키 알파벳/기존 포맷 유지, JSON 유효성 확인.

### Step B5 — 가상 FC 동기화 (`src/js/VirtualFC.js`)
- 가상 FC가 `vtol_*` CLI `get/set`을 처리하는 부분(있다면)에 신규 파라미터 기본값 추가. 없으면 건너뛰고 보고. (설계서 §7.1-4)

### Step B6 — 테스트 (`test/js/transitionSettings.test.js`)
- 신규 파라미터 파싱, 선택 항목 누락 시 필수만으로 파싱 성공, 필수 누락 시 `null`.
- `buildTransitionSetCommands`가 미지원 키를 제외하는지.
- 범위/기본값 테이블 정합성(각 `defaultValue`가 `min..max` 안).
- 실행: `npm run test`. 린트: `npx eslint src/components/tabs/TransitionTuningTab.vue src/js/transitionSettings.js`.

### Step B7 — 검증 및 마무리
1. 필수 5개만 응답하는 가상 응답으로 탭이 정상 표시되는지(신규 박스는 안내 표시).
2. 전체 응답 시 값 로드 → 수정 → `set` 명령 순서/내용 확인(저장 직전 로그 확인).
3. 파일 줄 끝은 LF 유지(CRLF로 바뀌지 않게 주의).
4. 커밋은 요청 시에만. 범위 외 파일(삭제된 md, `.vscode` 등)은 스테이징 금지.

---

## 3. 범위 밖 (이 지시서에서 하지 않음)
- 트림 현황/리셋 위젯, 서보 탭 `VTOL Tilt Pitch` 소스 변경, 모터 믹서 패널 M3 배지, 모드 탭 안내, MotorsTab 기체 드롭다운 잠금 (설계서 §7.1·§7.2의 나머지 항목) — 별도 작업.
- 트림(`vtol_trim_roll/tilt`) 펌웨어 구현, GPS 레스큐/믹서 프로파일 등 기존 설계서의 다른 펌웨어 항목.

## 4. 완료 기준
- [ ] (펌웨어) F1 Fade, F2 M3 독립 제어 구현 및 F405 두 타겟 빌드 통과, CLI `get/set/dump` 확인
- [ ] (펌웨어) 구현된 파라미터만 CLI에 노출, PG 버전 2로 상승
- [ ] 기존 5개 설정 동작 회귀 없음
- [ ] `mc2fwMotorFade` + M3 그룹 + 틸트 그룹 표시, 저장 시 `set` + `save` 수행
- [ ] 구펌웨어(신규 미지원)에서 탭 오류 없이 기존 기능 동작
- [ ] `npm run test`, ESLint 통과
- [ ] `locales/en/messages.json`만 수정
