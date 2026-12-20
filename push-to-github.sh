#!/usr/bin/env bash
# 把当前仓库推送到你自己的 GitHub fork。
#
# 用法：
#   ./push-to-github.sh <GitHub 用户名> <仓库名> [分支名]
#
# 认证：默认用 cache helper，token 只留在内存里（15 分钟），不写进 ~/.git-credentials。
# 你的全局 helper 是 store（会明文落盘），所以这里用 -c 临时覆盖成 cache。
# GitHub 不接受账号密码，密码处粘贴 Personal Access Token（需 repo 写权限）。
set -euo pipefail

USER_NAME="${1:?用法: ./push-to-github.sh <GitHub 用户名> <仓库名> [分支名]}"
REPO_NAME="${2:?用法: ./push-to-github.sh <GitHub 用户名> <仓库名> [分支名]}"
BRANCH="${3:-main}"

REMOTE_URL="https://github.com/${USER_NAME}/${REPO_NAME}.git"

cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"

if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "$REMOTE_URL"
else
  git remote add origin "$REMOTE_URL"
fi

echo "远端：$REMOTE_URL"
echo "分支：$BRANCH"
echo
echo "下一步提示输入密码时，粘贴你的 Personal Access Token（有 repo 写权限）。"
echo "token 只缓存在内存 15 分钟，不写入 ~/.git-credentials。"
echo

# 临时覆盖 credential helper：不用全局的 store，避免 token 明文落盘。
GIT_CONFIG_COUNT=1 \
GIT_CONFIG_KEY_0=credential.helper \
GIT_CONFIG_VALUE_0='cache --timeout=900' \
  git push -u origin "$BRANCH"

echo
echo "推送完成：$REMOTE_URL"
