# 바른AI API

확장이 쓰는 부분만 정리했습니다. 전체 문서는 [바른AI 공식 문서](https://bareun.ai/docs)에 있습니다.

## 공통

- 방식: `POST`, JSON (사용량 조회는 `GET`)
- 인증: `api-key` 헤더에 사용자의 API 키
- 앱 구분: `X-Bareun-App-Id` 헤더에 BKGA의 앱 ID. 공개 값이고 인증과 요금에 쓰이지 않습니다. 다른 이름으로 배포할 때는 [bareun.ai/apps](https://bareun.ai/apps)에서 새로 발급받습니다. ([앱 등록 규약](https://bareun.ai/docs/ko/3.5.0/howtouse/integration/byok-app-id))
- 코드: `src/bareun/client.ts`

## 요금과 제한

- 교정으로 보낸 **어절 수**만큼 사용량이 줄어듭니다. 요청 횟수는 요금과 관계없습니다. ([요금 안내](https://bareun.ai/product/billing-guide))
- 교정 요청 하나는 5,000자까지 처리합니다. 이 한도는 바뀔 수 있습니다. 넘는 부분은 오류 없이 버려지고, 응답의 [`truncation`](#잘린-응답)에만 표시됩니다. BKGA는 1,000자 이하로 나눠 보냅니다.
- 무료 요금제는 1초에 요청 하나만 받습니다.

## 교정

`https://api.bareun.ai/bareun.RevisionService/CorrectError`

```json
{
  "document": { "content": "이렇게 하면 되요.", "language": "ko-KR" },
  "encoding_type": "UTF32",
  "custom_dict_names": ["my-dictionary"],
  "config": { "disable_caret_spacing": true, "disable_vx_spacing": true }
}
```

`config`에는 사용자가 켠 설정만 넣습니다. 켠 설정이 없으면 `config`를 보내지 않습니다.

| BKGA 설정 | `config` | 그대로 두는 말 |
|---|---|---|
| `bkga.allowJoinedTerms` | `disable_caret_spacing` | 붙여 쓴 전문 용어 (인공지능) |
| `bkga.allowJoinedAuxiliaryVerbs` | `disable_vx_spacing` | "-아/-어" 뒤에 붙여 쓴 보조 용언 (꺼져간다) |

```json
{
  "revisedBlocks": [
    {
      "origin": { "content": "되요", "beginOffset": 7, "length": 2 },
      "revised": "돼요",
      "revisions": [{ "revised": "돼요", "category": "GRAMMER", "helpId": "h1" }],
      "lemma": "",
      "pos": "POS_UNK"
    }
  ],
  "helps": {
    "h1": { "comment": "'되어요'의 준말은 '돼요'입니다.", "ruleArticle": "한글 맞춤법 제35항" }
  }
}
```

- `beginOffset`과 `length`는 유니코드 코드 포인트 단위입니다. `src/core/offsets.ts`가 VS Code의 UTF-16 위치로 바꿉니다.
- 필드 이름은 `revisedBlocks`와 `revised_blocks`, 숫자는 `7`과 `"7"`, 분류는 이름과 번호를 모두 받습니다.
- 위치가 범위를 벗어나거나 `origin.content`가 원문과 다르면 그 항목을 버립니다.
- `GRAMMER`는 바른AI가 쓰는 철자입니다. 분류 목록은 `src/core/categories.ts`에 있습니다.
- 응답 시간은 글자 수보다 오류 개수에 따라 늘어납니다. 그래서 문서를 작은 요청으로 나눠 동시에 보냅니다.

### 잘린 응답

```json
{ "truncation": { "originalChars": 6200, "processedChars": 4991, "droppedChars": 1209, "droppedBeginOffset": 4991 } }
```

- `droppedBeginOffset` 뒤의 글은 검사하지 않은 글입니다. BKGA는 그 앞에서 끝난 문장의 결과만 저장하고, 나머지는 더 작은 요청으로 다시 보냅니다.
- 혼자 보내도 잘릴 만큼 긴 문장은 다시 보내지 않고, 답을 받지 못한 문장으로 표시합니다.
- 잘리지 않은 응답에는 `truncation`이 없습니다.
- 버린 글자가 사용량에 들어가는지는 공식 문서에 없습니다. BKGA는 들어가는 것으로 셉니다.

## 사용량 조회

`GET https://bareun.ai/api/v1/usage` (교정 API와 주소가 다릅니다)

```json
{
  "quota": { "limit": 20000, "used": 7400, "remaining": 12600, "onetime_balance": 0 },
  "limits": { "max_text_length": 5000, "rate_limit_per_sec": 1 }
}
```

- 남은 사용량은 `remaining`과 `onetime_balance`(단기 사용권)의 합입니다. `limit`이 `null`이면 제한이 없습니다.
- 사용량이 줄지 않습니다. 키마다 1분에 30회까지 조회할 수 있습니다.
- 설치형 서버에는 없습니다. 직접 지정한 서버를 쓰면 조회하지 않습니다.
- [공식 문서](https://bareun.ai/docs/ko/3.5.0/howtouse/api-usage)

## 사용자 사전

`https://api.bareun.ai/bareun.CustomDictionaryService/UpdateCustomDictionary`

```json
{
  "domain_name": "my-dictionary",
  "dict": {
    "domain_name": "my-dictionary",
    "np_set": { "name": "np_set", "type": "WORD_LIST", "items": { "바른AI": 1 } }
  }
}
```

- 사용자가 동기화를 실행할 때만 보냅니다. 단어를 넣고 빼는 것은 이 컴퓨터의 설정만 바꿉니다.
- 단어 하나만 추가하는 기능은 없습니다. 보낼 때마다 같은 이름의 사전 전체가 바뀝니다.
- 단어에 공백과 문장 부호를 넣을 수 없습니다. `src/core/dictionaryWords.ts`가 먼저 확인합니다.
- 바뀐 사전은 1분 안에 교정에 반영됩니다. 그동안은 넣거나 뺀 단어가 있는 문장의 결과를 저장하지 않습니다.
- 사전 종류: `np_set`(고유명사), `cp_set`(복합명사), `cp_caret_set`(복합명사 분리), `vv_set`(동사), `va_set`(형용사)

## 상태 코드

| 코드 | 뜻 |
|---|---|
| 200 | 성공 |
| 401, 403 | API 키 거부 |
| 429 | 초당 요청 한도나 사용량 초과. `Retry-After`가 있으면 따릅니다 |
| 5xx | 서버 오류 |

실패했을 때의 동작은 [docs/architecture.md](architecture.md#요청이-실패할-때)에 있습니다.
