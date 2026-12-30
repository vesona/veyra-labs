TITLE="Firewall rules that last"
AREA=network MINUTES=8

setup() {
  firewall-cmd -q --permanent --remove-service=http --remove-service=https --remove-service=ftp --remove-service=ntp 2>/dev/null
  local r p
  firewall-cmd --permanent --list-rich-rules | while read -r r; do firewall-cmd -q --permanent --remove-rich-rule="$r"; done
  for p in $(firewall-cmd --permanent --list-ports); do firewall-cmd -q --permanent --remove-port="$p"; done
  firewall-cmd -q --permanent --add-service=ftp
  firewall-cmd -q --reload
  remember PORT "$(pick 3306 5432 6379 8080)"
  remember SVC "$(pick http https ntp)"
  remember NET "10.$((RANDOM % 200 + 1)).$((RANDOM % 200 + 1)).0/24"
}

task() {
  cat <<END
In the default firewall zone:
1. Allow the $SVC service.
2. Stop allowing the ftp service.
3. Allow TCP port $PORT only from the network $NET, not from anywhere else.
The rules must be active now and still there after a reboot.
END
}

# Open by number, by a service that uses it, or by a rich rule with no source.
open_to_all() {
  local s
  firewall-cmd $1 --query-port="$PORT/tcp" >/dev/null && return 0
  for s in $(firewall-cmd $1 --list-services); do
    firewall-cmd $1 --info-service="$s" | grep -E '^ *ports:' | grep -qw "$PORT/tcp" && return 0
  done
  firewall-cmd $1 --list-rich-rules | grep "port=\"$PORT\"" | grep accept | grep -qv 'source '
}

check() {
  local when
  for when in "" --permanent; do
    local w=${when:+after a reload}; w=${w:-now}
    expect "$SVC is allowed ($w)" firewall-cmd $when --query-service="$SVC"
    expect "ftp is not allowed ($w)" sh -c "! firewall-cmd $when --query-service=ftp"
    if open_to_all "$when"; then no "port $PORT is not open to everyone ($w)"; else ok "port $PORT is not open to everyone ($w)"; fi
    expect "port $PORT is accepted from $NET ($w)" sh -c "firewall-cmd $when --list-rich-rules | grep 'source address=\"$NET\"' | grep 'port=\"$PORT\"' | grep -q accept || { z=\$(firewall-cmd --permanent --get-zones); for n in \$z; do firewall-cmd $when --zone=\$n --list-sources | grep -qF '$NET' && firewall-cmd $when --zone=\$n --query-port=$PORT/tcp && exit 0; done; exit 1; }"
  done
}
