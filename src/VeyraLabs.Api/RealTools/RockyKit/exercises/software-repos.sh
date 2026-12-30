TITLE="Add a package repository and install from it"
AREA=software MINUTES=8 SERVERB=yes

setup() {
  lab_net || return 1
  need_serverb
  rm -f /etc/yum.repos.d/practice*.repo
  local f
  # Remove only the sections that point to serverb, not a whole file of the system's own.
  for f in /etc/yum.repos.d/*.repo; do
    grep -q serverb "$f" || continue
    awk '/^\[/ { if (keep) printf "%s", block; block = ""; keep = 1 } /serverb/ { keep = 0 } { block = block $0 "\n" } BEGIN { keep = 1 } END { if (keep) printf "%s", block }' "$f" > "$f.new"
    cat "$f.new" > "$f"; rm -f "$f.new"
    grep -q '^\[' "$f" || rm -f "$f"
  done
  dnf -q -y remove tree zsh lsof >/dev/null 2>&1
  dnf -q clean all >/dev/null
  remember REPO "$(pick internal tools-mirror company)"
  remember PKG "$(pick tree zsh lsof)"
}

task() {
  cat <<END
1. Add a repository with the id  $REPO  for  http://serverb:8800/repo
   It is not signed, so do not check signatures for it. It must be enabled.
2. Install the package $PKG from that repository, not from any other.
END
}

check() {
  expect "the repository $REPO is enabled" sh -c "dnf -q repolist --enabled | awk '{print \$1}' | grep -qx $REPO"
  expect "it points to serverb" sh -c "dnf -q repoinfo $REPO | grep -q 'serverb:8800/repo'"
  expect "$PKG is installed" rpm -q "$PKG"
  expect "$PKG came from $REPO" test "$(dnf -q repoquery --installed --qf '%{from_repo}' "$PKG" 2>/dev/null | head -1)" = "$REPO"
}
