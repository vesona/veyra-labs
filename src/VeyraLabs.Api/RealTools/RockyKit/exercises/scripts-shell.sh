TITLE="Write a shell script that takes arguments"
AREA=scripts MINUTES=12 REBOOT=no

setup() {
  rm -f /usr/local/bin/sizes /usr/local/bin/tally /usr/local/bin/report
  remember NAME "$(pick sizes tally report)"
  remember LIMIT "$(pick 100 200 500)"
}

task() {
  cat <<END
Write the script /usr/local/bin/$NAME so that every user can run it as  $NAME DIR...

For each argument, in the order given, it prints one line:
    DIR: N      where N is the number of regular files directly in DIR
                that are larger than $LIMIT bytes
    DIR: not a directory      if it is not a directory
With no argument it prints  usage: $NAME DIR...  to standard error.
It ends with status 2 with no argument, 1 if any argument was not a directory,
and 0 otherwise.
END
}

check() {
  local s=/usr/local/bin/$NAME t out
  t=$(mktemp -d); chmod 755 "$t"
  mkdir "$t/a" "$t/b c" "$t/a/sub"
  head -c $((LIMIT + 50)) /dev/zero > "$t/a/big"
  head -c $((LIMIT + 1)) /dev/zero > "$t/a/bigger by one"
  head -c "$LIMIT" /dev/zero > "$t/a/exact"
  head -c $((LIMIT + 9)) /dev/zero > "$t/a/sub/deep"
  : > "$t/b c/empty"
  run() { runuser -u nobody -- "$s" "$@" 2>/dev/null; }
  expect "the script can be run by everyone" runuser -u nobody -- test -x "$s"
  out=$(cd "$t" && run a "b c"); local rc=$?
  expect "it counts correctly, also with a space in a name" test "$out" = $'a: 2\nb c: 0'
  expect "it ends with status 0 then" test "$rc" = 0
  out=$(cd "$t" && run missing a); rc=$?
  expect "it reports a missing directory and goes on" test "$out" = $'missing: not a directory\na: 2'
  expect "it ends with status 1 then" test "$rc" = 1
  run >/dev/null; rc=$?
  expect "with no argument it ends with status 2" test "$rc" = 2
  expect "the usage line goes to standard error" sh -c "runuser -u nobody -- $s 2>&1 >/dev/null | grep -qx 'usage: $NAME DIR...'"
  rm -rf "$t"
}
