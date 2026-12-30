TITLE="Edit a file quickly and exactly in vim"
AREA=tools MINUTES=6 REBOOT=no

setup() {
  dnf -q -y install vim-enhanced >/dev/null || return 1
  mkdir -p /srv/vim && chmod 1777 /srv/vim
  local i
  remember PORT "$(pick 8081 8443 9000 9443)"
  remember OLD "$(pick oldhost legacy primary)"
  remember NEW "$(pick newhost cluster standby)"
  {
    echo "# service settings"
    echo "listen_port = 80"
    for i in $(seq 1 12); do echo "upstream$i = $OLD.example.com:70$((10 + i))"; done
    echo "# DEBUG block"
    echo "debug = true"
    echo "debug_level = 9"
    echo "debug_file = /tmp/debug.log"
    echo "# end"
    echo "timeout = 30"
    echo "owner = nobody"
  } > /srv/vim/service.conf
  chmod 666 /srv/vim/service.conf
  sed -e "s/^listen_port = .*/listen_port = $PORT/" -e "s/$OLD\.example/$NEW.example/g" \
      -e '/^debug/d' -e '/^# DEBUG block/d' -e '/^timeout/d' /srv/vim/service.conf \
    | sed '1a timeout = 30' > "$STATE/vim.expected"
}

task() {
  cat <<END
Edit /srv/vim/service.conf:
1. Change listen_port to $PORT.
2. Replace every $OLD.example.com with $NEW.example.com.
3. Delete the whole debug block: the "# DEBUG block" line and the three debug lines.
4. Move the timeout line so it is the second line of the file.
END
}

check() {
  expect "listen_port is $PORT" grep -qx "listen_port = $PORT" /srv/vim/service.conf
  expect "no $OLD host is left" sh -c "! grep -q '$OLD.example' /srv/vim/service.conf"
  expect "the debug block is gone" sh -c "! grep -qiE '^(# )?debug' /srv/vim/service.conf"
  expect "timeout is the second line" test "$(sed -n 2p /srv/vim/service.conf)" = "timeout = 30"
  expect "nothing else changed" cmp -s /srv/vim/service.conf "$STATE/vim.expected"
}
