/** The manual pages of the security jobs' terminal. */
import type { Command } from '../screens/manuals'
import type { Job } from './job'

const page = (use: string, does: string, example?: string): Command => ({ use, does, example })

const everywhere: Command[] = [
  page('ssh <server>', 'Signs in to a server from the laptop.', 'ssh web-1'), page('exit', 'Signs out of a server, or leaves a root shell.'),
  page('console <server>', 'Opens a server’s own screen from the laptop, past every firewall. For when you shut yourself out.'),
  page('sudo <command>', 'Runs one command as root. sudo -i opens a root shell.'),
  page('ls -l <folder>', 'Lists files with who may read and change them.'), page('cat <file>', 'Prints a file.'), page('less <file>', 'Prints a file here.'),
  page('nano <file>', 'Opens a file in an editor. Files under /etc need sudo in front. vi and vim open the same editor.', 'sudo nano /etc/hosts'), page('vi <file>', 'Opens the same editor as nano.'), page('vim <file>', 'Opens the same editor as nano.'),
  page("sed -i 's/old/new/' <file>", 'Changes text in a file. Without -i it only prints the result. /text/d deletes the lines with a text.'),
  page('grep <text> <file>', 'Prints the lines with a text. -v prints the others, -c counts, -i ignores capitals.', 'grep POST access.log'),
  page('awk <program> <file>', 'Prints chosen columns of each line.', "awk '{print $1}' access.log"),
  page('sort <file>', 'Sorts lines. -n by number, -r from the end.'), page('uniq -c', 'Counts lines that follow each other and are the same. Sort first.', "awk '{print $1}' access.log | sort | uniq -c"),
  page('head <file>', 'Prints the first ten lines.'), page('tail <file>', 'Prints the last ten lines.'), page('wc <file>', 'Counts lines, words and characters.'), page('cut -d <mark> -f <column> <file>', 'Prints one column.'),
  page('echo <text>', 'Prints text.'), page('printf <text>', 'Prints text, with \\n for a new line.'),
  page('tee -a <file>', 'Adds what comes through a pipe to a file. With sudo it reaches files that > does not.', 'echo "text" | sudo tee -a /etc/some.conf'),
  page('cp <from> <to>', 'Copies a file.'), page('mv <from> <to>', 'Moves or renames a file.'), page('rm <file>', 'Deletes a file.'), page('mkdir <folder>', 'Makes a folder.'), page('touch <file>', 'Makes an empty file.'),
  page('chmod <mode> <file>', 'Sets who may read and change a file.', 'sudo chmod 600 secret.key'), page('chown <user> <file>', 'Gives a file to another user.'),
  page('cd <folder>', 'Changes the folder you are in.'), page('pwd', 'Says which folder you are in.'), page('id', 'Says who you are.'), page('whoami', 'Says who you are.'), page('hostname', 'Says which computer you are on.'),
  page('curl <address>', 'Asks for a web page. -i shows the status, -X POST sends one, -o /dev/null hides the page.', 'curl -i http://web-1/'),
  page('nc -zv <server> <port>', 'Tries whether a port answers. Refused means nothing listens. Timed out means a firewall dropped it.', 'nc -zv cache-1 6379'),
  page('systemctl status <service>', 'Says whether a service runs, and why it does not.'), page('systemctl list-units', 'Lists the services, whether they run and whether they start by themselves.'),
  page('systemctl restart <service>', 'Stops and starts a service, so that it reads its settings.'), page('systemctl reload <service>', 'Lets a service read its settings without stopping. Not every service can.'),
  page('systemctl start <service>', 'Starts a service.'), page('systemctl stop <service>', 'Stops a service.'), page('systemctl enable <service>', 'Lets a service start by itself after a restart. --now starts it at once as well.'), page('systemctl disable <service>', 'Keeps a service from starting by itself.'),
  page('journalctl -u <service>', 'Prints what a service has logged.'), page('ss -tlnp', 'Lists the ports that programs listen on. The address before the port says from where they can be reached. The names need sudo.'),
  page('ufw status', 'Shows the firewall and its rules. The first rule that fits decides.'), page('ufw allow from <address> to any port <port>', 'Lets in one address on one port.', 'sudo ufw allow from 192.0.2.10 to any port 443 proto tcp'),
  page('ufw allow <port>/tcp', 'Lets everybody in on one port.'), page('ufw enable', 'Switches the firewall on. What no rule allows is refused from then on, your own way in too.'), page('ufw delete <rule>', 'Takes a rule away.', 'sudo ufw delete allow 443/tcp'), page('ufw disable', 'Switches the firewall off.'),
  page('uname -r', 'Says which kernel runs. A new one runs only after a restart.'), page('reboot', 'Restarts a server.'),
]
const packages: Command[] = [
  page('apt update', 'Asks the software sources what is new. It installs nothing.'), page('apt list --upgradable', 'Lists what has a newer version.'), page('apt install <package>', 'Installs a package, or updates that one alone.'),
  page('apt upgrade', 'Updates everything and restarts what it updates.'), page('apt full-upgrade', 'The same, and removes packages where that is needed.'), page('apt-get upgrade', 'Updates everything, but keeps back what would need a new package.'),
  page('apt changelog <package>', 'Shows what changed in a package.'), page('apt policy <package>', 'Shows the version that is installed and the newest one.'), page('apt-cache policy <package>', 'The same as apt policy.'),
  page('apt-mark hold <package>', 'Keeps a package as it is. unhold lets go of it, showhold lists them.'), page('dpkg -l', 'Lists the installed packages with their full versions.'), page('unattended-upgrade', 'Installs security updates, as the server would do at night.'),
]
const signingIn: Command[] = [
  page('ssh <user>@<server>', 'Signs in as another account. Asks for its password where the server takes one.', 'ssh marta@files-1'),
  page('sudo sshd -t', 'Checks the SSH server’s settings without using them.'),
  page('sudo sshd -T', 'Prints the settings that count. With -C user=<name>,addr=<address> it applies the Match blocks for them.'),
]
const own: Record<string, Command[]> = {
  guessing: signingIn,
  leaver: [...signingIn, page('ssh -i <file> <user>@<server>', 'Signs in with the key in that file.'),
    page('id <user>', 'Shows which groups an account is in.'), page('sudo useradd -m <name>', 'Makes an account and its home folder. It has no password yet.'),
    page('echo "<user>:<password>" | sudo chpasswd', 'Sets a password.'), page('sudo usermod', '-aG <group> adds a group, -L and -U lock and unlock the password, -e sets the day the account ends, -s the shell.'),
    page('sudo chage -l <user>', 'Shows when an account ends.'), page('sudo gpasswd -d <user> <group>', 'Takes an account out of a group.'), page('sudo userdel <user>', 'Removes an account. With -r its home folder goes too.')],
  patch: [...packages, page('redis-cli <command>', 'Talks to Redis. -h names another server, -a gives the password.', 'redis-cli -h cache-1 ping'), page('redis-cli config set <name> <value>', 'Changes a setting of the running Redis. It is gone after a restart, unless config rewrite writes it down.')],
  unpatched: [...packages, page('nginx -t', 'Checks nginx’s settings without using them.'), page('nginx -s reload', 'Loads nginx’s settings.'), page('parceline users', 'Lists the accounts of Parceline.'), page('parceline users remove <name>', 'Removes an account.'), page('parceline tokens', 'Lists the keys that programs sign in with.'), page('parceline tokens revoke <key>', 'Takes a key’s effect away.'), page('parceline version', 'Says which version runs.')],
}
const mail: Command[] = [
  page('dig <name> <type>', 'Looks up a record as the rest of the world sees it. +short prints only the answer.', 'dig example.com TXT +short'), page('dig @mx1 <name> <type>', 'Asks your own name server, which knows a change first.'), page('dig -x <address>', 'Finds the name that belongs to an address.'), page('host <name>', 'A short dig.'),
  page('named-checkzone <zone> <file>', 'Reads a zone file and says what is wrong with it.', 'named-checkzone example.com /etc/bind/db.example.com'), page('rndc reload', 'Lets BIND load its zones again. The journal of named says how that went.'),
  page('opendkim-genkey -b 2048 -d <domain> -s <selector> -D <folder>', 'Makes a key: selector.private for the server and selector.txt, the record for the zone.'), page('opendkim-testkey -d <domain> -s <selector> -k <file> -vvv', 'Compares a private key with the record in DNS. “key not secure” only means that DNSSEC is not in use.'),
]
export const manualOf = (job: Job): Command[] => [...everywhere, ...(own[job.id] ?? mail)]
