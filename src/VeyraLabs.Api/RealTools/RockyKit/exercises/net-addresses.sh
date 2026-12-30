TITLE="Static IPv4, IPv6, names and DNS from nothing"
AREA=network MINUTES=10

setup() {
  [ -n "${LAB_NIC:-}" ] || { echo "No practice network card was set up."; return 1; }
  local u
  for u in $(nmcli -g UUID con show); do
    [ "$(nmcli -g connection.interface-name con show "$u")" = "$LAB_NIC" ] && nmcli con delete "$u" >/dev/null
  done
  hostnamectl set-hostname localhost.localdomain
  sed -i '/# practice$/!{/\.lab\.example\.com/d}' /etc/hosts
  local n=$((RANDOM % 150 + 50))
  remember CON "$(pick office backend storage mgmt)"
  remember IP4 "192.168.50.$n"
  remember IP6 "fd00:50::$((RANDOM % 900 + 100))"
  remember GW4 "192.168.50.1"
  remember DNS "192.168.50.$((RANDOM % 20 + 2))"
  remember SEARCH "$(pick corp dev ops).example.com"
  remember HOST "$(pick web db app mail)$((RANDOM % 8 + 1)).lab.example.com"
  remember PEER "printer$((RANDOM % 9 + 1)).lab.example.com"
  remember PEERIP "192.168.50.$((RANDOM % 20 + 220))"
}

task() {
  cat <<END
The network card $LAB_NIC has no connection profile. Create one called  $CON  with:

  IPv4   $IP4/24, gateway $GW4
  IPv6   $IP6/64
  DNS    $DNS, search domain $SEARCH

It must come up by itself at boot. Set the host name to $HOST,
and make the name $PEER resolve to $PEERIP without DNS.
Leave the other network card as it is.
END
}

check() {
  val() { nmcli -g "$1" con show "$CON" 2>/dev/null | tr -d '\\'; }
  expect "the profile $CON is active on $LAB_NIC" test "$(nmcli -g GENERAL.CONNECTION dev show "$LAB_NIC")" = "$CON"
  expect "it connects by itself" test "$(val connection.autoconnect)" = yes
  expect "IPv4 is manual" test "$(val ipv4.method)" = manual
  expect "$LAB_NIC has $IP4/24" sh -c "ip -4 addr show $LAB_NIC | grep -qw 'inet $IP4/24'"
  expect "the IPv4 gateway is $GW4" test "$(val ipv4.gateway)" = "$GW4"
  expect "$LAB_NIC has $IP6/64" sh -c "ip -6 addr show $LAB_NIC | grep -qw 'inet6 $IP6/64'"
  expect "DNS server $DNS is set" sh -c "nmcli -g ipv4.dns con show $CON | grep -qw '$DNS'"
  expect "search domain $SEARCH is set" sh -c "nmcli -g ipv4.dns-search con show $CON | grep -qw '$SEARCH'"
  expect "the host name is $HOST" test "$(cat /etc/hostname 2>/dev/null)" = "$HOST"
  expect "$PEER resolves to $PEERIP" sh -c "getent hosts $PEER | grep -qw '$PEERIP'"
}
