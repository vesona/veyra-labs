/** Who wrote the page, by its address. */
const publishers: [string, string][] = [
  ['attack.mitre.org', 'MITRE ATT&CK'], ['owasp.org', 'OWASP'], ['nist.gov', 'NIST'], ['cisa.gov', 'CISA'], ['rfc-editor.org', 'RFC Editor'],
  ['iana.org', 'IANA port registry'], ['learn.microsoft.com', 'Microsoft Learn'], ['manpages.ubuntu.com', 'Ubuntu manual'],
  ['ubuntu.com', 'Ubuntu documentation'], ['docs.redhat.com', 'Red Hat documentation'], ['rockylinux.org', 'Rocky Linux documentation'],
  ['man7.org', 'Linux manual'], ['firewalld.org', 'firewalld documentation'], ['netplan.readthedocs.io', 'Netplan documentation'],
  ['sudo.ws', 'sudo manual'], ['kernel.org', 'Linux kernel documentation'], ['debian.org', 'Debian documentation'],
  ['apache.org', 'Apache documentation'], ['zeek.org', 'Zeek documentation'], ['nmap.org', 'Nmap documentation'],
  ['freedesktop.org', 'systemd documentation'], ['gnu.org', 'GNU manual'],
  ['support.microsoft.com', 'Microsoft Support'], ['support.apple.com', 'Apple Support'], ['developer.apple.com', 'Apple Developer'],
  ['docs.aws.amazon.com', 'AWS documentation'], ['docs.docker.com', 'Docker documentation'], ['github.com', 'GitHub'], ['git-scm.com', 'Git documentation'],
  ['sqlite.org', 'SQLite documentation'], ['postgresql.org', 'PostgreSQL documentation'], ['ncsc.gov.uk', 'UK NCSC'], ['juniper.net', 'Juniper documentation'],
  ['cisco.com', 'Cisco documentation'], ['sre.google', 'Google SRE'], ['virtualbox.org', 'VirtualBox manual'], ['openbsd.org', 'OpenBSD manual'],
  ['elastic.co', 'Elastic documentation'], ['first.org', 'FIRST'], ['ibm.com', 'IBM'], ['netfilter.org', 'netfilter'], ['yaml.org', 'YAML'],
  ['curl.se', 'curl documentation'], ['datatracker.ietf.org', 'IETF'], ['dns.google', 'Google Public DNS'], ['servicenow.com', 'ServiceNow documentation'],
]

/** The name of the site a page is on. */
export function publisherOf(url: string) {
  const { hostname } = new URL(url)
  return publishers.find(([host]) => hostname === host || hostname.endsWith(`.${host}`))?.[1] ?? hostname
}
