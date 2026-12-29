# 수심 (susim)

꼬리질문으로 CS 지식의 깊이를 재는 면접 학습 웹앱입니다. 하루 4장, 약 5분씩 CS, Java/Spring 면접 질문을 보지 않고 설명하는 연습을 합니다. 아이폰 홈 화면에 추가해서 씁니다. 서버와 로그인이 없고, 진도는 기기 안에만 저장됩니다.

## 하루 4장

처음에는 하루 새 질문 3개와 복습 최대 12개로 만들었습니다. 직접 써 보니 분량이 부담돼 앱을 열지 않게 돼서, 매일 끝낼 수 있는 양으로 다시 설계했습니다.

- **새 개념 1개**: 한 화면을 읽고, 가린 다음 말해봅니다.
- **복습 최대 3장**: 1일, 5일, 15일째에 꼬리질문 1, 꼬리질문 2, 본 질문 순서로 묻습니다. 나중에 물어볼 답은 첫날 한 화면에 모두 들어 있습니다.
- **밀려도 4장**: 복습이 많이 밀린 날은 새 개념 없이 복습만 합니다.
- **확실함**: 15일째 질문까지 막힘없이 말한 카드입니다. 마지막에 막히면 10일을 다시 기다립니다.
- 하루를 마칠 때마다 수심이 10m씩 깊어지고, 쉬어도 줄지 않습니다.

## 실행

```bash
npm start   # http://localhost:5173
npm test    # 복습 규칙과 카드 형식 검사
```

## 구성

| 파일 | 역할 |
|---|---|
| `cards/*.json` | 카드 내용. `order.json`이 출제 순서 |
| `srs.js` | 복습 간격, 하루 목록, 예전 기록 옮기기, 백업 검사 규칙 |
| `app.js`, `style.css` | 화면 |
| `character.js` | 캐릭터. 그림 파일 없이 WebGL 셰이더로 그립니다 |
| `tests/` | 테스트 |

## 출처와 라이선스

- 질문: [ksundong/backend-interview-question](https://github.com/ksundong/backend-interview-question) ([CC BY-NC 2.0 KR](https://creativecommons.org/licenses/by-nc/2.0/kr/)). 질문을 고르고 다듬었으며, 답과 설명, 꼬리질문은 공식 문서를 참고해 새로 썼습니다.
- 더 읽을 글: [Integerous/goQuality-dev-contents](https://github.com/Integerous/goQuality-dev-contents) (MIT)에서 골랐습니다.
- 원본 조건에 따라 영리 목적으로 사용할 수 없습니다.
