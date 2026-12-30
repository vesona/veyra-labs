TITLE="A web server that SELinux is holding back"
AREA=security MINUTES=12

setup() {
  dnf -q -y install httpd policycoreutils-python-utils >/dev/null || return 1
  systemctl disable --now httpd >/dev/null 2>&1
  local p d
  # Remove what earlier attempts added.
  for p in 82 8282 8444 9191; do semanage port -d -p tcp "$p" 2>/dev/null; firewall-cmd -q --permanent --remove-port="$p/tcp"; done
  for d in /srv/intranet /srv/portal /srv/status; do semanage fcontext -d "$d(/.*)?" 2>/dev/null; semanage fcontext -d "$d" 2>/dev/null; rm -rf "$d"; done
  setsebool -P httpd_can_network_connect off httpd_enable_homedirs off
  firewall-cmd -q --reload
  remember PORT "$(pick 82 8282 8444 9191)"
  remember DIR "/srv/$(pick intranet portal status)"
  remember BOOL "$(pick httpd_can_network_connect httpd_enable_homedirs)"
  remember WORD "page-$RANDOM"
  mkdir -p "$DIR" && echo "$WORD" > "$DIR/index.html"
  chcon -R -t var_t "$DIR"
  cat > /etc/httpd/conf.d/practice.conf <<END
Listen $PORT
<VirtualHost *:$PORT>
    DocumentRoot "$DIR"
    <Directory "$DIR">
        Require all granted
    </Directory>
</VirtualHost>
END
  sed -i 's/^Listen 80$/#Listen 80/' /etc/httpd/conf/httpd.conf
}

task() {
  local what
  [ "$BOOL" = httpd_can_network_connect ] && what="connect to other servers over the network" || what="publish pages from home directories"
  cat <<END
The web server is set up to serve $DIR on port $PORT, but it does not work.

Without changing its configuration files or the SELinux mode:
1. Make it start at every boot and serve $DIR/index.html on port $PORT.
2. Allow other machines to reach that port through the firewall.
3. Allow the web server to $what.
END
}

check() {
  expect "httpd starts at boot" systemctl is-enabled httpd
  expect "the page is served on port $PORT" sh -c "curl -s --max-time 5 http://localhost:$PORT/ | grep -qx $WORD"
  expect "the port is labelled for web servers" sh -c "semanage port -l | grep '^http_port_t' | grep -qw $PORT"
  expect "the files have a web content label" sh -c "ls -Z $DIR/index.html | grep -qE 'httpd_sys_|public_content_'"
  expect "that label would survive a relabel (not only chcon)" sh -c "[ -z \"\$(restorecon -Rnv $DIR)\" ] && matchpathcon -n $DIR/index.html | grep -qE 'httpd_sys_|public_content_'"
  expect "the boolean is on" sh -c "getsebool $BOOL | grep -q 'on$'"
  expect "the boolean stays on after a reboot" sh -c "semanage boolean -l | grep -E '^$BOOL +\\(on +, +on\\)'"
  expect "the firewall allows port $PORT, permanently" firewall-cmd --permanent --query-port="$PORT/tcp"
  expect "the firewall allows port $PORT now" firewall-cmd --query-port="$PORT/tcp"
}
