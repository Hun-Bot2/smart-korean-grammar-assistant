---
name: release
description: BKGA 새 버전 준비와 배포 (버전, 변경 이력, 테스트, PR, 태그, Marketplace)
argument-hint: "<버전, 예: 1.2.0>"
disable-model-invocation: true
---

# 릴리스 $ARGUMENTS

버전이 비어 있으면 `CHANGELOG.md`의 `[Unreleased]`를 보고 유의적 버전으로 제안한 뒤 확인을 받습니다.

## 1. 준비

1. `git status`가 깨끗한지, `main`이 원격과 같은지 확인합니다.
2. `release/<버전>` 브랜치를 만듭니다.
3. `npm version <버전> --no-git-tag-version`으로 버전을 바꿉니다.
4. `CHANGELOG.md`의 `[Unreleased]`를 `[<버전>] - <오늘 날짜>`로 바꾸고, 첫 줄에 한 문장 요약을 적습니다.

## 2. 검증

모두 통과해야 다음으로 갑니다.

1. `npm run check`
2. `npm run audit`
3. `npm run test:integration`
4. `VSCODE_VERSION=1.85.0 npm run test:integration`
5. `npm run package`를 실행하고 `.vsix`에 `package.json`, `README.md`, `CHANGELOG.md`, `LICENSE`, `out/`, `media/`만 있는지 확인합니다.

## 3. PR

1. 제목 `Release <버전>`으로 커밋하고 push한 뒤 PR을 만듭니다. 본문은 이번 버전의 변경 이력입니다.
2. CI가 통과하면 멈추고, 사용자에게 병합을 요청합니다.

## 4. 배포

병합된 뒤, 아래 단계마다 사용자에게 확인을 받습니다.

1. `docs/security.md`의 배포 설정이 끝났는지 확인합니다. `gh api repos/Hun-Bot2/smart-korean-grammar-assistant/environments/marketplace`에 `required_reviewers`가 없으면 멈춥니다. Trusted Publishing 등록은 사용자에게 묻습니다.
2. `main`에서 `v<버전>` 태그를 만들어 push합니다. `.github/workflows/publish.yml`이 확장을 만들고 승인을 기다립니다.
3. `gh run download <실행 번호> -n vsix`로 그 파일을 받아, 실행 요약의 sha256과 같은지 확인합니다.
4. 사용자가 GitHub의 실행 화면에서 직접 배포를 승인합니다. 대신 승인하지 않습니다.
5. GitHub 릴리스 `v<버전>`을 만들고 3에서 받은 `.vsix`를 첨부합니다. 본문은 이번 버전의 변경 이력입니다.
6. 보안 문제를 고친 버전이면 문제가 있는 이전 버전을 내릴지 묻습니다.
   - GitHub: `gh release delete v<이전 버전> --cleanup-tag`
   - Marketplace: 사용자가 [게시자 페이지](https://marketplace.visualstudio.com/manage)의 More Actions > Reports > Manage에서 **Delete this version**을 누릅니다. 최신 버전은 지울 수 없습니다.
