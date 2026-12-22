# 수심 (susim)

꼬리질문으로 CS 지식의 깊이를 재는 면접 학습 웹앱입니다. 하루 새 질문 3개와 복습으로 CS, Java/Spring 면접 질문을 보지 않고 설명하는 연습을 합니다. 아이폰 홈 화면에 추가해서 씁니다. 서버와 로그인이 없고, 진도는 기기 안에만 저장됩니다.

## 실행

```bash
npm start   # http://localhost:5173
npm test    # 복습 규칙과 카드 형식 검사
```

## 구성

| 파일 | 역할 |
|---|---|
| `cards/*.json` | 카드 내용. `order.json`이 출제 순서 |
| `srs.js` | 복습 간격, 꼬리질문, 하루 목록, 백업 검사 규칙 |
| `app.js`, `style.css` | 화면 |
| `character.js` | 캐릭터. 그림 파일 없이 WebGL 셰이더로 그립니다 |
| `tests/` | 테스트 |

## 출처와 라이선스

- 질문: [ksundong/backend-interview-question](https://github.com/ksundong/backend-interview-question) ([CC BY-NC 2.0 KR](https://creativecommons.org/licenses/by-nc/2.0/kr/)). 질문을 고르고 다듬었으며, 답과 설명, 꼬리질문은 공식 문서를 참고해 새로 썼습니다.
- 더 읽을 글: [Integerous/goQuality-dev-contents](https://github.com/Integerous/goQuality-dev-contents) (MIT)에서 골랐습니다.
- 원본 조건에 따라 영리 목적으로 사용할 수 없습니다.
