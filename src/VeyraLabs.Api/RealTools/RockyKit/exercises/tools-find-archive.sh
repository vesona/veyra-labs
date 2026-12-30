TITLE="Find, filter, link and archive"
AREA=tools MINUTES=10 REBOOT=no

setup() {
  dnf -q -y install tar bzip2 gzip >/dev/null || return 1
  id auditor >/dev/null 2>&1 || useradd auditor
  rm -rf /srv/case /root/found /root/errors.txt /root/case.tar.* /root/case-link /root/case-hard
  mkdir -p /srv/case/{logs,mail,tmp}
  local i
  for i in $(seq 1 30); do
    local f=/srv/case/$(pick logs mail tmp)/item$i.txt
    printf 'entry %s\n%s: code %s\n' "$i" "$(pick ERROR WARN INFO error)" $((RANDOM % 900 + 100)) > "$f"
    [ $((i % 4)) = 0 ] && chown auditor: "$f"
  done
  echo "read me" > /srv/case/README
  remember ZIP "$(pick gzip bzip2)"
}

task() {
  local ext=gz; [ "$ZIP" = bzip2 ] && ext=bz2
  cat <<END
As root:
1. Copy every file under /srv/case that belongs to the user auditor into /root/found
   (all directly in that folder), keeping owner and times.
2. Write every line under /srv/case that starts with ERROR (that exact case) into
   /root/errors.txt, without file names.
3. Archive the folder /srv/case into /root/case.tar.$ext, compressed with $ZIP.
4. Make /root/case-link a symbolic link and /root/case-hard a hard link to /srv/case/README.
END
}

check() {
  local ext=gz; [ "$ZIP" = bzip2 ] && ext=bz2
  local want have
  want=$(find /srv/case -type f -user auditor -printf '%f\n' | sort)
  have=$(find /root/found -maxdepth 1 -type f -printf '%f\n' 2>/dev/null | sort)
  expect "/root/found holds exactly auditor's files" test "$want" = "$have"
  expect "their owner was kept" test -z "$(find /root/found -type f ! -user auditor 2>/dev/null)"
  expect "errors.txt has exactly the ERROR lines" test "$(grep -rh '^ERROR' /srv/case | sort)" = "$(sort /root/errors.txt 2>/dev/null)"
  expect "the archive is compressed with $ZIP" sh -c "file -b /root/case.tar.$ext | grep -qi '^$ZIP'"
  expect "the archive holds the whole folder" test "$(tar -tf /root/case.tar.$ext 2>/dev/null | grep -c 'item[0-9]*\.txt$')" = 30
  expect "case-link is a symbolic link to the README" test "$(readlink -f /root/case-link)" = /srv/case/README
  expect "case-link is symbolic" test -L /root/case-link
  expect "case-hard is a hard link to the README" sh -c "test ! -L /root/case-hard && test /root/case-hard -ef /srv/case/README"
}
