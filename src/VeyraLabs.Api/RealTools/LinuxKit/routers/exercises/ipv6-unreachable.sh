TITLE="The file server is gone over IPv6"
AREA=networking
MINUTES=25
REBOOT=no

NET=$HOME_DIR/ipv6-net
TOPO=$NET/net.clab.yml
PC4=10.1.10.10 PC6=2001:db8:10::10
SRV4=10.3.30.10 SRV6=2001:db8:30::10
FRR_IMAGE=quay.io/frrouting/frr:10.6.2

in_node() { docker exec "$@"; }
reaches() { in_node "$1" ping -c1 -W1 "$2"; }
both() { reaches pc "$1" && reaches srv "$2"; }
# All five are running and every cable is in: after a restart of the machine the containers come back without them.
cabled() {
  local port
  for port in r1:eth1 r1:eth2 r1:eth3 r2:eth1 r2:eth2 r3:eth1 r3:eth2 r3:eth3 pc:eth1 srv:eth1; do
    in_node "${port%:*}" ip link show "${port#*:}" >/dev/null 2>&1 || return 1
  done
}

# Builds the containers and cables from the files in $NET. The routers keep what is saved in their folders.
deploy() {
  (cd "$NET" && containerlab deploy -t "$TOPO" --reconfigure) > "$NET/deploy.log" 2>&1 ||
    { echo "The network could not be started:"; tail -n 15 "$NET/deploy.log"; exit 1; }
}

# One of a few things is wrong each time.
break_it() {
  case ${VEYRA_FAULT:-$((RANDOM % 3))} in
    0) sed -i '/^interface eth1$/,/^exit$/{/ipv6 ospf6/d}' "$NET/r3/frr.conf" ;;
    1) sed -i 's/^ipv6 forwarding$/no ipv6 forwarding/' "$NET/r3/frr.conf" ;;
    2) sed -i 's|ipv6 address 2001:db8:10::1/64|ipv6 address 2001:db8:100::1/64|' "$NET/r1/frr.conf" ;;
  esac
}

start() {
  if [ -f "$TOPO" ]; then (cd "$NET" && containerlab destroy -t "$TOPO" --cleanup) >/dev/null 2>&1; fi
  rm -rf "$NET"
  mkdir -p "$NET"
  sed "s|@IMAGE@|$FRR_IMAGE|" "$KIT/net/net.clab.yml" > "$TOPO"
  for r in r1 r2 r3; do
    mkdir "$NET/$r"
    cp "$KIT/net/daemons" "$KIT/net/vtysh.conf" "$NET/$r/"
    cp "$KIT/net/$r.conf" "$NET/$r/frr.conf"
  done
  break_it
  deploy
  sleep 20   # the routers need a moment to find each other
  # Each router writes its file its own way once, so that later only real differences show as unsaved.
  local r
  for r in r1 r2 r3; do in_node $r vtysh -c 'write memory' >/dev/null || { echo "Router $r did not start."; exit 1; }; done
  task
}

saved() {
  local r
  for r in r1 r2 r3; do
    diff <(in_node $r vtysh -c 'show running-config' 2>/dev/null | tidy_config) <(tidy_config < "$NET/$r/frr.conf") >/dev/null || return 1
  done
}
tidy_config() { grep -vE '^(Building configuration|Current configuration|frr version|frr defaults|end$|!|$|log syslog)'; }

check() {
  [ -f "$TOPO" ] || { echo "Start the task first."; exit 1; }
  # After a restart of the machine: build the network again from what was saved.
  if ! cabled; then deploy; sleep 20; fi
  if until_ok 30 both $SRV6 $PC6; then
    ok "The PC and the server reach each other over IPv6"
  else
    no "The PC and the server reach each other over IPv6"
  fi
  expect "The PC and the server still reach each other over IPv4" until_ok 20 both $SRV4 $PC4

  local label="IPv6 keeps working when the link between r1 and r3 fails"
  local up; up=$(in_node r1 ip -o link show eth3 up)
  in_node r1 ip link set eth3 down
  if until_ok 30 both $SRV6 $PC6; then ok "$label"; else no "$label"; fi
  [ -z "$up" ] || in_node r1 ip link set eth3 up

  expect "Each router's changes are saved" saved
}

task() {
  cat <<'TEXT'
The office PC can no longer reach the file server over IPv6. IPv4 still works. Find out why and fix it.

THE NETWORK

  pc --- r1 ------------------- r3 --- srv
          \                    /
           +------- r2 -------+

  r1 eth1 to pc    10.1.10.1/24   2001:db8:10::1/64   (pc is .10 and ::10)
  r3 eth1 to srv   10.3.30.1/24   2001:db8:30::1/64   (srv is .10 and ::10)
  r1 eth2, r2 eth1   10.0.12.0/30   2001:db8:12::/64
  r2 eth2, r3 eth2   10.0.23.0/30   2001:db8:23::/64
  r3 eth3, r1 eth3   10.0.13.0/30   2001:db8:13::/64

The routers tell each other their routes with OSPF (for IPv4) and OSPFv3 (for IPv6), all in area 0.

DONE WHEN

  - pc and srv reach each other over IPv6 and over IPv4.
  - IPv6 still works if the link between r1 and r3 fails.
  - Your changes are saved, so they are still there after a restart.

GETTING IN (on netlab)

  sudo docker exec -it r1 vtysh     a router: r1, r2 or r3. "exit" leaves.
  sudo docker exec -it pc sh        the PC or the server: pc or srv.

The routers run FRR, free router software. vtysh is its command line, made to feel like Cisco's.

IF YOU KNOW CISCO, THESE DIFFER

                          Cisco IOS                          FRR
  Interface names         GigabitEthernet0/1                 eth1
  IPv4 address            ip address 10.0.0.1 255.255.255.0  ip address 10.0.0.1/24
  Route IPv6              ipv6 unicast-routing               ipv6 forwarding
  OSPFv3 on an interface  ipv6 ospf 1 area 0                 ipv6 ospf6 area 0
  OSPFv3 settings         ipv6 router ospf 1                 router ospf6
  OSPFv3 neighbors        show ipv6 ospf neighbor            show ipv6 ospf6 neighbor
  One interface           show ipv6 interface Gi0/1          show interface eth1
  Save                    write memory                       write memory

Newer Cisco software can also write OSPFv3 as "router ospfv3".
Names such as GigabitEthernet0/1 are only examples.
TEXT
}
