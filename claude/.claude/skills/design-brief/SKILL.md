---
name: design-brief
description: 다른 AI(Antigravity, Gemini, Codex 등)에게 화면·UI 디자인이나 시안을 시킬 명령을 쓸 때 사용한다. Use when writing a prompt that asks another AI to design a screen, UI or mockup.
---

# 디자인 명령 쓰기

- 화면 전체가 무엇인지 하나로 정한다. 콘셉트는 그 제품의 내용에서 고른다.
- 정보를 나열하지 말고 그 세계의 물건으로 바꾼다. (체력 → 무대를 비추는 등불)
- 가장 중요한 장면이 그 콘셉트에서 어떻게 보이는지 쓴다.
- 흔한 웹페이지 모양은 금지한다. 생김새는 맡긴다.
- 참고 디자인을 주면 베낀 것이 나온다. 콘셉트만 준다.
- 내용의 개수는 정해져 있지 않다고 쓴다.
- 첫 버전을 거르지 말고 바로 사용자에게 보여 준다.
- 여러 콘셉트를 동시에 시킬 때 한 콘셉트에서 나온 용어나 이름을 공통 명령에 넣지 않는다. 넣으면 모든 시안이 그 콘셉트 쪽으로 쏠린다. 용어는 원래 게임의 말로 준다.
- 화면이 받을 데이터 틀(타입 파일 등)이 있으면 같이 넣고, 그 필드만 쓰되 빠짐없이 화면에 쓰라고 적는다. 안 주면 데이터를 지어내거나 값을 코드에 박아 넣는다.

예시: [그림자 극장](example.md)

## 보내는 법 (제미나이 agy)

- 작업 폴더를 따로 만들어 필요한 파일만 복사해 넣고, 그 폴더에서 돌린다. 원본과 다른 시안은 보이지 않게 한다
- 파일을 만들게 하면 허락할 명령을 `--settings`로 미리 정한다. 안 정하면 명령이 막혀서 아무것도 못 하고 끝난다
  `agy -p "$(cat brief.md)" --mode accept-edits --effort high --settings '{"allowNonWorkspaceAccess":false,"permissions":{"allow":["command(cp)","command(ls)","command(cat)","command(find)","command(grep)","command(sed)","command(head)","command(tail)","command(wc)"]}}' --log-file agy.log > agy.out 2>&1 < /dev/null &`
- 타입체크·포맷 검사를 시킬 거면 그 명령(`command(tsc)`, `command(prettier)` 등)도 허락 목록에 넣는다. 목록에 없는 명령을 쓰려다 막히면 거기서 끝난다
- 쓸 수 있는 명령은 명령문에도 적는다 ("쓸 수 있는 터미널 명령은 …뿐이다")
- 고칠 게 생기면 새로 돌리지 말고 그 대화를 이어서 시킨다. `--conversation <ID>`(ID는 `agy conversations list`), 가장 최근 대화면 `--continue`. 이전 맥락을 그대로 갖고 고친다
- zsh에서 파일 여러 개를 변수 하나에 담아 `for f in $FILES`로 돌리면 띄어쓰기로 안 나뉜다. 배열(`files=(a b)`, `"${files[@]}"`)을 쓰거나 하나씩 복사한다
- 로그에서 `authenticated successfully as` 뒤 계정이 `$AGY_ACCOUNT`(`zsh/.aliases/local.zsh`에 있음)와 같은지 보고, 다르면 바로 멈춘다
- 묻기만 할 때(코드 읽고 답하기)는 `--mode plan --sandbox`
