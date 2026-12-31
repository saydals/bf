원격 저장소 대신 로컬 저장소에서 작업.
https://github.com/saydals/y3vtol ->\\wsl.localhost\Ubuntu\home\betaflight\y3votl
https://github.com/saydals/bf -> \\wsl.localhost\Ubuntu\home\betaflight\configurator



# Y3 VTOL 작업지시서 v2 — M3 테일 모터 최소 구현 (Fade-out + 독립 호버 제어)

> 대상: 코딩 AI. 이 문서만 보고 순서대로 구현할 수 있도록 작성됨.
> 기존 `y3vtol.md`(Transition 탭 작업지시서)의 **후속·대체 문서**. 조사 결과 기존 지시서의 F1~F3 / B1~B7은 **전부 미실행** 상태임을 확인했으므로, 아래 원칙에 따라 범위를 줄여 재작성했다.
>
> **3대 원칙**
>
> 1. **최소 범위** — 처음 시작하는 작업이므로 꼭 필요한 것만 구현한다. 이번 = F1(Fade) + F2(M3 독립 제어 4종) + 대응 UI. F3(틸트 그룹) 등은 별도 작업으로 분리.
> 2. **PG 버전 올림 금지(원칙)** — 기존 `PG_VTOL_CONFIG`는 구조체·버전(1) 그대로 유지한다. 신규 파라미터는 **신규 PG를 만들어** 수용한다(§1). 기존 PG 수정이 불가피한 경우에만 버전 올림을 허용하며, 이때는 사전에 사용자에게 보고한다.
> 3. **커밋/푸시는 사용자 명령 시에만** — 특히 `bf` 저장소는 커밋 시 push와 GitHub Pages 배포가 자동으로 일어남(`2.md` 규칙). 임의 커밋 금지.
>
> **저장소(로컬 경로 아닌 원격 기준)**
>
> - 펌웨어: https://github.com/saydals/y3vtol (브랜치 `master`, Betaflight 4.5.4 기반 Y3 VTOL 포크, F405 전용 빌드)
> - 컨피규레이터: https://github.com/saydals/bf (브랜치 `master`) — `2.md` 운영 규칙 + `AGENTS.md`(Vue 3 규칙) 준수
> - 작업 시작 전 각 저장소를 클론/풀하여 최신 `master`에서 시작한다. 아래 파일 경로는 클론 루트 기준 상대경로로 표기한다(예: `src/main/flight/mixer.c`).
>
> 근거 문서(펌웨어 저장소): `Y3_VTOL_비행제어_및_믹싱_설계서.md`(§4.1, §4.2, §5.2, §6 — 가장 중요), `y3vtol_design.md`, `y3vtol-mixing-plan.md`, 기존 `y3vtol.md`.

---

## 0. 조사 결과 — 현재 상태 (2026-12-31 기준, 검증 완료)

### 0.1 펌웨어 (`saydals/y3vtol`, 최신 커밋 `bd41688`)

- `src/main/flight/vtol.h` / `vtol.c`(141줄): `vtolConfig_t`에 기존 5개 필드뿐. `PG_REGISTER_WITH_RESET_TEMPLATE(vtolConfig_t, vtolConfig, PG_VTOL_CONFIG, 1)` — **버전 1**. 기본값 전부 0.
- `src/main/cli/settings.c` 1804~1808행: `vtol_mc2fw_delay_ms`, `vtol_fw2mc_delay_ms`, `vtol_mc2fw_tilt_ms`, `vtol_fw2mc_tilt_ms`, `vtol_mc2fw_motor_delay_ms` 5개 등록.
- `src/main/flight/mixer.c` 437~458행(`applyMixToMotors` 하단): MC→FW 전환 중 `vtolIsMc2FwMotorDelayActive()`이면 `tailOutput = motorOutputMixSign * (scaledAxisPidPitch * 1.333333f) + throttle`로 M3(`motor[2]`) 구동. **Hold 끝나면 즉시 컷(Fade 없음)**. 이 블록 뒤에 Disarmed 블록이 있어 디스암 시 전체 덮음(순서 유지할 것).
- 믹싱 정규화: `mixTable()`의 min/max 루프(735행 부근)와 `applyMixerAdjustment` / `applyMixerAdjustmentEzLand` / `applyMixerAdjustmentLinear` 3종이 **전체 모터 대상**(M3 포함). `motorMixRange = motorMixMax - motorMixMin`(781행 부근).
- `src/main/flight/mixer_init.c` 83~87행: Y3 트리콥터 mmix `mixerTricopter[]` — M1 `{1.0, -1.0, -0.666667, 0}`, M2 `{1.0, +1.0, -0.666667, 0}`, M3 `{1.0, 0, +1.333333, 0}`. (설계서 §4.1 목표는 M1/M2 Pitch=0.)
- `mixerTricopterMotorCorrection()`은 항상 `0.0f` 반환(`mixer_tricopter.c` 50~54행) — Y3에서 무관심.
- `src/main/flight/pid.c`: `pidResetIterm()`(240행, **전축** 리셋), `pidLevel()`(354행), I-term 적분·`applyItermRelax`(746~814행 부근).
- **포크의 신규 PG 추가 선례**: `PG_POSHOLD_CONFIG`(ID 561, `position_hold.c` 50행, 버전 0) — 이번 신규 PG도 같은 방식으로 추가한다.
- `src/main/pg/pg_ids.h` 161~163행: `PG_VTOL_CONFIG 560`, `PG_POSHOLD_CONFIG 561`, `PG_BETAFLIGHT_END 561`.
- **PG 리셋 동작 확인**(`src/main/pg/pg.c` 76~80행): 저장된 버전과 현재 버전이 다르면 해당 PG **전체**가 기본값으로 리셋됨 → PG 버전을 올리면 사용자의 기존 vtol 5개 튜닝값이 날아간다. 이것이 §1 정책의 이유.

### 0.2 컨피규레이터 (`saydals/bf`, 최신 커밋 `2afb6c6`)

- `src/js/transitionSettings.js`: `TRANSITION_SETTINGS` 5개(key/name/min/max), `TRANSITION_DEFAULTS`(전부 0), `parseTransitionValue/parseTransitionParams/buildTransitionSetCommands/hasCliError`. `optional`/`group` 개념 없음.
- `src/components/tabs/TransitionTuningTab.vue`: `UiBox` 2개(MC→FW / FW→MC), `SettingRow` + `UInputNumber`, `:max="2000"` 등 하드코딩. 전송은 CLI(`get`/`set` + `saveAndReconnect()`)만 사용 — **MSP 신규 코드 금지 원칙 유지**.
- `src/js/VirtualFC.js`: `handleVirtualCli`(397~414행)가 `get/set`을 처리하되 화이트리스트 `_virtualCliValues` 방식. Y3 가상 장치(else 분기, 344~360행 부근)는 **vtol_* 값이 비어 있어** 가상 FC에서 Transition 탭이 "미지원"으로 표시됨 → B5에서 보강.
- 번역: `locales/en/messages.json`에 `transitionTuning*` 키 존재. 테스트: `test/js/transitionSettings.test.js`.

### 0.3 계약 원칙 (기존 지시서 §0.3 승계)

- 펌웨어↔컨피규레이터 연동은 **CLI(`get`/`set`/`save`)만**. 신규 MSP 코드 추가 금지.
- 모든 `vtol_*` 신규 파라미터는 `MASTER_VALUE`(프로파일 공통).
- §2 표의 CLI 이름·범위·기본값이 **계약**이다. 펌웨어에서 바꾸면 컨피규레이터도 같이 바꾼다.
- 동작이 구현되지 않은 파라미터는 CLI/UI에 노출하지 않는다. (이번 5개는 전부 실동작 구현 대상)

---

## 1. PG 정책 (이번 지시서의 핵심 규칙)

1. **`PG_VTOL_CONFIG`는 절대 수정하지 않는다.** 구조체 필드·등록 버전(1)·`settings.c` 1804~1808행 모두 불변. 사용자의 기존 5개 설정이 펌웨어 업그레이드 후에도 EEPROM에서 보존되어야 한다.
2. **신규 파라미터 5개는 신규 PG `PG_VTOL_TAIL_CONFIG`(ID 562)에 수용한다.**
   - `src/main/pg/pg_ids.h`: `#define PG_VTOL_TAIL_CONFIG 562` 추가, `PG_BETAFLIGHT_END` 561 → 562 갱신.
   - `src/main/flight/vtol.h`에 신규 구조체 `vtolTailConfig_t`, `vtol.c`에 `PG_REGISTER_WITH_RESET_TEMPLATE(vtolTailConfig_t, vtolTailConfig, PG_VTOL_TAIL_CONFIG, 0)` + `PG_RESET_TEMPLATE`(기본값은 §2 표). 신규 PG라 버전 0으로 시작(포크 `posHoldConfig` 선례와 동일).
   - 구 EEPROM에는 이 PG가 없으므로 첫 부팅 시 기본값으로 생성될 뿐, **기존 어떤 설정도 리셋되지 않는다.**
   - 구조체 이름은 `vtolTailConfig_t`로 하나, fade(`mc2fw_motor_fade_ms`)도 M3(테일 모터) 설정이므로 이 PG에 함께 넣는다.
3. **버전 올림 예외**: `vtolConfig_t` 기존 필드의 타입·의미 변경이 불가피한 경우에만 `PG_VTOL_CONFIG` 1→2 올림을 허용한다. 이 경우 "기존 vtol 5개 설정이 기본값으로 초기화됨"을 사용자에게 보고하고 승인받은 후 진행. **이번 범위(F1/F2)에는 해당 사항 없음.**

---

## 2. 파라미터 계약 (신규 5개, 전부 `PG_VTOL_TAIL_CONFIG`, 전부 `MASTER_VALUE`)

| key(UI)        | CLI 이름                   | 기본값 | 범위     | 타입   | 그룹       | 의미                                                                      |
| -------------- | -------------------------- | ------ | -------- | ------ | ---------- | ------------------------------------------------------------------------- |
| mc2fwMotorFade | `vtol_mc2fw_motor_fade_ms` | 0      | 0–3000   | uint16 | transition | MC→FW 전환에서 Hold 종료 후 M3 출력을 0으로 서서히 줄이는 시간            |
| tailFf         | `vtol_tail_ff`             | 20     | 0–100    | uint8  | tail       | M3 쓰로틀 피드포워드 K_ff (%) — "호버 중 Pitch I-term 평균 ≈ 0" 기준 튜닝 |
| tailIdle       | `vtol_tail_idle`           | 6      | 0–100    | uint8  | tail       | 호버 중 M3 최소 아이들 (%)                                                |
| tailMax        | `vtol_tail_max`            | 100    | 0–100    | uint8  | tail       | M3 최대 출력 상한 (%)                                                     |
| levelPitch     | `vtol_level_pitch`         | 0      | −200–200 | int16  | tail       | 트리콥터 동체 목표 피치 수평 기준 오프셋 (0.1° 원시 정수)                 |

- **fade 기본값 0 = 기존 동작과 완전 동일**(설계서 권장 800은 벤치 확인 후 사용자가 튜닝). `tail_*` 기본값은 설계서 §5.2 기준.
- `level_pitch`는 0.1° 원시 정수를 그대로 CLI/UI에 노출한다(×0.1 변환 UI 없음 — 도움말에 단위 표기만).
- 컨피규레이터의 범위 표기는 이 표를 그대로 사용한다. 변경 필요 시 펌웨어와 합의 후 §2를 갱신하는 것으로 계약 확정.

---

# Part A — 펌웨어 (`saydals/y3vtol`)

> 공통 규칙: 각 단계 후 `make TARGET=SOLOGOODF405WING`(또는 `FLYINGRCVTOLMINI`) 빌드가 통과해야 다음으로 넘어간다. 주석은 기존처럼 한국어 가능. **어떤 단계에서도 `vtolConfig_t`/PG_VTOL_CONFIG는 건드리지 않는다(§1).**

### Step A0 — 준비

1. 두 원격 저장소를 클론(또는 pull)해 최신 `master` 확인. 작업용 브랜치 생성 권장(예: `work/m3-tail`).
2. 기본 빌드 통과 확인: `make TARGET=SOLOGOODF405WING`.

### Step A1 — 신규 PG 등록 (저장소 계층만) *(필수, 가장 먼저)*

§1-2 절차대로 `PG_VTOL_TAIL_CONFIG`를 만들고 §2의 5개 파라미터를 `settings.c`의 기존 vtol 블록(1808행) 뒤에 신규 블록으로 등록한다.

- 검증(통과 못 하면 다음 단계 금지):
  - [ ] 두 타겟 빌드 통과
  - [ ] CLI `get`/`set`/`dump`/`diff all`에 신규 5개가 표시·저장됨
  - [ ] 기존 5개(`PG_VTOL_CONFIG`)의 `dump` 출력·값 불변
  - [ ] EEPROM `save` 후 재부팅 시 신규 값 유지 (버전 올림이 없으므로 기존 설정도 그대로)

### Step A2 — F1: M3 Fade-out (`vtol_mc2fw_motor_fade_ms`) *(필수)*

1. `vtol.c`: M3 활성 창을 Hold+Fade로 확장 — 내부 활성 종료 시점을 `activeMotorDelayMs + fade`로 갱신(`vtolNotifyTransitionStart`에서 `activeMotorFadeMs`도 저장).
2. `vtol.c/h`: `float vtolGetMc2FwTailGain(void)` 추가 — Hold 구간 1.0, 이후 `fade_ms` 동안 smoothstep(`x*x*(3-2x)`)로 1→0, 이후 0 및 내부 상태 종료. `fade_ms==0`이면 기존 동작과 완전 동일해야 함. 디스암/활성 프로파일이 비행기가 아니면 즉시 종료 로직은 기존 유지.
3. `vtolIsMc2FwMotorDelayActive()`는 "Hold 또는 Fade 진행 중"이면 true가 되도록 확장(믹서의 M3 구동 조건이므로).
4. `mixer.c` 437~458행 Hold 블록: `tailOutput`에 gain 적용 — **(계산된 출력 − motorOutputMin)에 gain을 곱해** `motorOutputMin + (tailOutput - motorOutputMin) * gain`으로 변환(단순 선형 보간 금지), 이후 기존 clamp/failsafe 분기 유지.
- 검증: 빌드, `fade=0`에서 이전과 동일(코드 리뷰 + `dump`), 디스암 즉시 정지, fade 설정이 실제 감속 시간에 반영.

### Step A3 — F2: M3 독립 호버 제어 (`tail_ff`, `tail_idle`, `tail_max`, `level_pitch`) *(필수, 비행 안전 직결)*

설계서 §4.1/§4.2 그대로. 트리콥터 모드에서 M3를 일반 mmix 정규화에서 완전히 분리하고 독립 수평 제어기로 구동한다.

1. **게이트 함수**: `vtolTailControlActive()` 신규 — `mixerIsTricopter() && mixerRuntime.motorCount == VTOL_MOTOR_COUNT`(Y3 트리콥터 모드 판정). `vtol.c/h` 또는 `mixer_tricopter.c`에 배치.
2. **정규화 분리**: `mixTable()`의 min/max 루프(735행 부근)와 `applyMixerAdjustment`/`applyMixerAdjustmentEzLand`/`applyMixerAdjustmentLinear`의 모든 루프가 `normMotorCount = vtolTailControlActive() ? 2 : mixerRuntime.motorCount`만 순회하도록 수정. → `motorMixRange`와 throttle clamp가 M1/M2만 반영(pid.c의 motor-mix-range 기반 안티와인드업도 자동으로 M1/M2 기준이 됨).
3. **mmix 테이블**: `mixer_init.c` 83~87행 `mixerTricopter[]`의 M1/M2 pitch 계수 `-0.666667f` → `0.0f`(설계서 §4.1: Roll ±1, Pitch 0). M3 행은 2번에서 배제되어 사실상 미사용 — "M3는 applyMixToMotors의 Y3 테일 경로에서 독립 구동" 주석 명시.
4. **M3 제어식** (`applyMixToMotors`, 기존 Hold 블록과 같은 위치·같은 출력 변환 패턴 사용):

   ```
   pidPitch = scaledAxisPidPitch            // 기존 Hold 블록과 동일 전처리(PID_MIXER_SCALING 정규화, 부호 규약 동일)
   m3 = tail_ff/100·T + G_air(T)·pidPitch   // K_h·δx 항은 F3까지 상수 0 (자리만 주석)
   m3 = constrainf(m3, min(idle,max)/100, max/100)   // idle>max 방어
   motor[2] = motorOutputMin + motorOutputRange·m3   // 이후 motorRangeMin/Max clamp (기존 패턴)
   ```
   - `G_air(T)`: `T<0.05` → 0, `0.05≤T≤0.20` 선형 램프 0→1, `T>0.20` → 1.
   - 일반 모터 출력 루프도 `normMotorCount`만 순회(M3는 이 경로에서 기록하지 않음).
5. **3대 보호 로직**(설계서 §4.2-2):
   - ① 지상 게이트: `G_air==0` 구간에서 `pidData[FD_PITCH].I = 0`(pid.c에 축별 헬퍼 `pidResetItermAxis(FD_PITCH)` 추가 권장 — 기존 `pidResetIterm()`은 전축 리셋이라 부적합). m3는 clamp에 의해 자동으로 idle.
   - ② 양방향 anti-windup: M3가 idle/max에 포화된 동안 해당 방향 Pitch I-term 적분 정지. 믹서→pid 정보 전달은 `vtolTailClampSign()`(−1/0/+1) 노출 → pid.c의 FD_PITCH I-term 적분 위치에서 clamp 방향과 반대 부호의 적분만 스킵(트리콥터 활성 시만).
   - ③ 포화 분리: 2번의 정규화 분리로 자동 충족.
6. **level_pitch**: `pid.c` `pidLevel()`의 FD_PITCH 목표각에 `vtolTailConfig()->level_pitch × 0.1°` 오프셋 추가(트리콥터 활성 시만, Angle/Horizon 수평 모드에만 적용).
7. **F1과 우선순위**: MC→FW Hold/Fade 중에는 A2(Hold 블록) 경로가 우선. FW→MC 전환 후(및 트리콥터 체류 중)에는 F2 상시. 디스암 시 기존 Disarmed 블록이 전체 덮음 — 블록 순서(Hold/테일 → Disarmed) 유지 확인.
- 검증: 빌드 2타겟, 프롭 제거 벤치(설계서 §6 STEP 1~3: 모터 순서·방향, 트리콥터 모드에서 M1/M2는 Roll에만 반응·M3는 idle~max 범위 내 구동, 디스암 시 M3 정지). 가능하면 미사용 DEBUG 슬롯에 `m3/G_air/clamp` 기록(블랙박스 튜닝용) — 여유 없으면 생략.
- **비행 안전**: 이 단계는 트리콥터 비행 특성을 바꾼다. 구현 후 반드시 코드 레벨 설명과 벤치 시험 결과를 사용자에게 보고하고, **실비행 시험은 사용자가 수행한다.** 롤백 수단은 이전 펌웨어 헥스 재플래시(레거시 토글은 만들지 않음 — 최소 범위 원칙).

### Step A4 — 마무리 검증

- `dump`/`diff all`에 기존 5개 + 신규 5개 전부 출력 확인.
- 구 설정 EEPROM 로드 시 기존 5개 보존 확인(PG 버전 미변경이므로 당연하지만 실제로 확인할 것).
- `grep -rn "vtolConfig" src/main` — 참조 코드 전부 컴파일 통과.
- 두 타겟(`SOLOGOODF405WING`, `FLYINGRCVTOLMINI`) 빌드 + flash/RAM 사용량 보고.
- 최종 파라미터 표를 §2에 반영해 컨피규레이터와 계약 확정(변경 시만).

---

# Part B — 컨피규레이터 (`saydals/bf`)

> 시작 조건: Part A의 해당 그룹(A1/A2, A3)이 빌드까지 통과해 CLI 이름·범위가 확정된 후. `AGENTS.md`(Nuxt UI v4 컴포넌트, `<style scoped>` 금지, 하드코딩 색 금지, 손댄 레거시 JS는 JSDoc)와 `2.md` 준수.

### Step B1 — 설정 정의 확장 (`src/js/transitionSettings.js`)

1. `TRANSITION_SETTINGS` 항목에 `group`(`"transition"` | `"tail"`), `optional`(boolean), `defaultValue` 필드 추가. 기존 5개는 `optional: false`, `group: "transition"`으로 명시.
2. §2 표의 신규 5개를 추가(모두 `optional: true`): `mc2fwMotorFade`(group `transition`), `tailFf`/`tailIdle`/`tailMax`/`levelPitch`(group `tail`).
3. `TRANSITION_DEFAULTS`는 `defaultValue` 기반으로 생성.
4. `parseTransitionParams` 수정: **필수** 중 하나라도 없으면 기존대로 `null`. **선택** 항목은 못 읽으면 `params`에서 제외하고, 지원 여부를 함께 반환(예: `supported: Set<key>` 또는 별도 함수 — 반환 형태를 바꾸면 호출부·테스트 동시 수정).
5. `buildTransitionSetCommands(params, supportedKeys)` — 지원되는 키만 `set` 생성(미지원 항목에 `set`를 보내면 `###ERROR`로 저장 전체가 실패함).
6. `@typedef` JSDoc 갱신.

### Step B2 — 탭 로직 (`TransitionTuningTab.vue` `<script setup>`)

1. `loadData()`: 선택 항목의 `###ERROR` 응답은 예외로 던지지 않고 "미지원"으로 기록. 필수 항목 오류는 기존대로 throw.
2. `supportedKeys`를 `ref`/`Set`로 보관. 템플릿에서 `v-if="supportedKeys.has('tailFf')"` 등으로 사용.
3. `snapshotParams`/`dirty`: 지원되는 키만 비교 대상.
4. `save()`: B1-5 빌더 사용. 순서·오류 처리·`saveAndReconnect()`는 기존 유지.
5. 하드코딩된 `:max="2000"` 등 제거 → `TRANSITION_SETTINGS`의 min/max 바인딩.

### Step B3 — UI (템플릿)

기존 `UiBox`/`SettingRow`/`UInputNumber`만 사용. `<style scoped>` 신규 금지, 하드코딩 색 금지.

1. **MC→FW 박스**: `mc2fwMotorDelay` 행 바로 아래에 `mc2fwMotorFade` 행 추가.
2. **신규 박스 "M3 tail motor (tricopter hover)"**: `tailFf`, `tailIdle`, `tailMax`, `levelPitch`. 상단에 경고 `UiBox type="warning"`("프롭 제거 후 벤치 확인" — 벤치 시험 전까지 값 변경 주의). 보조 설명: M3는 일반 `mmix`가 아닌 독립 제어(`vtol_tail_ff` + Pitch PID)임을 명시.
3. **검증**: `tailIdle > tailMax`면 경고 문구 + 저장 버튼 비활성(`computed`).
4. **미지원 처리**: tail 그룹 전체가 미지원이면 박스 안에 안내 문구 표시(`transitionTuningOptionUnsupported`). fade는 미지원 시 해당 행만 숨김/비활성.
5. `transitionTuningNotice` 문구에 "M3 Hold 후 Fade로 서서히 정지" 내용 반영해 갱신.
6. 마크업은 기존 행 패턴 유지 우선(최소 변경). `v-for` 그룹 렌더링은 선택.

### Step B4 — 번역 (`locales/en/messages.json`만)

- 신규 키: `transitionTuningMc2fwMotorFade`(+`Help`), `transitionTuningTailSection`, `transitionTuningTailWarning`, `transitionTuningOptionUnsupported`, `transitionTuningTailFf`/`TailIdle`/`TailMax`/`TailPitch`(각 `+Help`).
- 도움말에는 단위·권장 튜닝 포함(예: tail_ff는 "호버 중 Pitch I-term 평균이 0 근처가 되도록", level_pitch는 "0.1° 단위 원시값").
- 다른 로케일 수정 금지(Crowdin). JSON 유효성 확인.

### Step B5 — 가상 FC (`src/js/VirtualFC.js`)

- Y3 가상 장치(else 분기, 344~360행 부근)의 `_virtualCliValues`에 **기존 5개 + 신규 5개** `vtol_*` 기본값을 문자열로 추가(기존 `gps_rescue_*` 패턴 참고). 이래야 가상 FC로 탭의 로드/수정/저장/미지원 분기 전부를 검증할 수 있다.
- Autopilot 가상 장치 분기는 건드리지 않음(기존 동작 유지).

### Step B6 — 테스트 (`test/js/transitionSettings.test.js`)

- 신규 파라미터 파싱 / 선택 항목 누락 시 필수만으로 파싱 성공 / 필수 누락 시 `null`.
- `buildTransitionSetCommands`가 미지원 키를 제외하는지.
- 각 `defaultValue`가 `min..max` 안에 있는지.
- 실행: `npm run test`. 린트: `npx eslint src/components/tabs/TransitionTuningTab.vue src/js/transitionSettings.js src/js/VirtualFC.js`.
- 파일 줄 끝 LF 유지.

---

## 3. 범위 밖 (이 지시서에서 하지 않음)

- **F3 틸트 그룹 전체**: `vtol_tilt_fb_limit`, `vtol_tilt_yaw_limit`, `vtol_poshold_tilt_gain`, `vtol_tail_torque_ff`, `vtol_tilt_pitch_ff`, `INPUT_RESERVED_14` 활성화, 트리콥터 기본 `smix` 변경 — 별도 지시서로 분리.
- 트림(`vtol_trim_roll/tilt`) 및 수평 트림 위젯.
- 신규 MSP 코드, 서보 탭/모터 탭/모드 탭 UI 변경, 다국어(locales/en 외) 수정.
- `PG_VTOL_CONFIG` 구조체·버전 변경(§1 예외 절차 없이는 금지).

## 4. 완료 기준

- [ ] (펌웨어) `PG_VTOL_CONFIG` 버전 1·구조체 불변 — diff에서 확인 보고
- [ ] (펌웨어) `PG_VTOL_TAIL_CONFIG`(562) 등록, 신규 5개 `get/set/dump` 동작
- [ ] (펌웨어) A2 Fade + A3 M3 독립 제어 구현, 두 F405 타겟 빌드 통과
- [ ] (펌웨어) `fade=0`·`tail` 기본값에서 기존 5개 설정 동작 회귀 없음
- [ ] (컨피규레이터) fade 행 + M3 박스 표시·저장(`set`+`save`), `tailIdle≤tailMax` 검증 동작
- [ ] (컨피규레이터) 신규 미지원 펌웨어(기존 5개만)에서 탭 오류 없이 기존 기능 동작
- [ ] `npm run test`, ESLint 통과 / `locales/en/messages.json`만 수정
- [ ] 커밋·푸시 없이 작업 디렉터리로만 전달 (사용자 요청 시에만 커밋 — 자동 push/Pages 주의)

## 5. 보고 요령

1. PG 정책 준수 확인: `pg_ids.h`/`vtol.c`/`settings.c` diff에서 기존 PG 불변·신규 PG 추가만 보였는지 명시.
2. A3(비행 안전 직결)은 코드 레벨 설명(정규화 분리·3대 보호 로직 동작 방식)과 벤치 시험 결과를 반드시 포함. 실비행은 사용자 수행.
3. flash/RAM 사용량, 빌드 타겟, CLI 파라미터 최종 표 첨부.
4. 확정 필요한 사항이 생기면 추측하지 말고 사용자에게 질문(`2.md` 규칙 4).
