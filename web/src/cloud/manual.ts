/** The manual pages of the cloud jobs' terminal. The `aws` ones come from the list of commands that it knows. */
import type { Command } from '../screens/manuals'
import shapes from './shapes.json' with { type: 'json' }

const page = (use: string, does: string, example?: string): Command => ({ use, does, example })

export const manual: Command[] = [
  page('aws help', 'Lists the services that are simulated here. aws ec2 help lists the commands of one, and aws ec2 create-vpc help the options of one.'),
  page('aws s3 ls <address>', 'Lists buckets, or the files in one.', 'aws s3 ls s3://my-bucket/folder/'),
  page('aws s3 cp <from> <to>', 'Copies a file to, from or between buckets. A dash prints it.', 'aws s3 cp s3://my-bucket/list.txt -'),
  page('aws s3 rm <address>', 'Deletes a file from a bucket.'),
  page('aws s3 mb <address>', 'Makes a bucket.'),
  ...Object.entries(shapes).flatMap(([service, commands]) => Object.keys(commands).map((name) => page(`aws ${service} ${name} <options>`, `aws ${service} ${name} help lists its options.`))),
  page('curl <address>', 'Fetches a web page or file. -I shows only the headers, -m 5 gives up after five seconds.', 'curl -I http://198.51.100.7/'),
  page('nc -zv <address> <port>', 'Tries whether a port answers. Refused means the packet arrived and nothing listens. Timed out means it was dropped on the way.', 'nc -zv 10.0.2.15 5432'),
  page('ping <address>', 'Tries whether a server answers at all, over ICMP. Many networks drop it.'),
  page('ssh ec2-user@<address>', 'Signs in to a server with the office key. -J ec2-user@<jump-host> goes by way of another server, and -A lends it your key.', 'ssh -J ec2-user@198.51.100.7 ec2-user@10.0.2.15'),
  page('mail <number>', 'Lists the mail of security@fernside.example, or opens one message.', 'mail 1'),
  page('psql -h <address> -U <user> -d <database> -c <statement>', 'On a server: runs one statement on a PostgreSQL database. The password is taken from PGPASSWORD.', "PGPASSWORD=$SECRET psql -h 10.0.0.5 -U app -d shop -c 'SELECT 1'"),
  page('exit', 'Signs out of a server.'),
  page('sudo dnf check-update', 'On a server: asks the software sources on the internet for updates. It changes nothing.'),
  page('nano <file>', 'Opens a file in an editor. A new name makes a new file.', 'nano policy.json'),
  page('cat <file>', 'Prints a file.'), page('ls', 'Lists the files here.'), page('rm <file>', 'Deletes a file.'), page('cp <from> <to>', 'Copies a file.'), page('mv <from> <to>', 'Renames a file.'),
  page('echo <text>', 'Prints text. > file puts it in a file. A name with $ in front gives what it stands for.', 'VPC=vpc-0a1b2c; echo $VPC'),
  page('grep <text> <file>', 'Prints the lines with this text. It also works behind a pipe.'), page('head <file>', 'Prints the first ten lines.'), page('tail <file>', 'Prints the last ten lines.'), page('wc <file>', 'Counts lines, words and characters.'), page('sort <file>', 'Sorts lines.'),
  page('hostname', 'Says which computer you are on.'), page('whoami', 'Says who you are here.'),
]
