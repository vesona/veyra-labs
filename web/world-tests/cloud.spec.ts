/** The cloud jobs, done by typing: ways that work, and half-right ones that must not pass. This file holds the answers. */
import { expect, test } from '@playwright/test'
import { catalog } from '../src/cloud/catalog'
import { jobs, verdict } from '../src/cloud/jobs'
import { empty, named } from '../src/cloud/model'
import { call } from '../src/cloud/operations'
import { reach } from '../src/cloud/reach'
import { newSession, prompt, type as line, type Session } from '../src/cloud/shell'

const job = (id: string) => jobs.find((j) => j.id === id)!
/** Types text as somebody would paste it: line by line. */
function typed(id: string, text: string, round = 0, from?: Session) {
  let session = from ?? newSession(job(id).start(round))
  const out: string[] = []
  for (const one of text.trim().split('\n')) { const next = line(session, one.replace(/^ {2,}(?=aws|\w+=|--)/, '')); session = next.session; out.push(...next.out) }
  const failed = job(id).tasks.filter((t) => !t.ok(session.desk)).map((t) => t.name)
  return { session, out: out.join('\n'), failed, how: verdict(job(id), session.desk) }
}
function solves(id: string, text: string, round = 0) {
  const result = typed(id, text, round)
  expect(result.out).not.toMatch(/An error occurred|not simulated|command not found|syntax error|Unknown options|Error parsing|No such file/)
  expect(result.failed).toEqual([])
  expect(result.session.begun).toBeUndefined()
  return result
}
/** Passes everything but these. */
const falls = (id: string, text: string, names: RegExp[], round = 0) => {
  const { failed } = typed(id, text, round)
  for (const name of names) expect(failed.some((f) => name.test(f)), `${name} should fail, failed: ${failed.join(' | ') || 'nothing'}`).toBe(true)
  expect(failed.length).toBe(names.length)
}

test('every job starts unfinished, and is listed', () => {
  expect(jobs.map((j) => j.id).sort()).toEqual(catalog.map((c) => c.id).sort())
  for (const j of jobs) for (let round = 0; round < 3; round++) expect(verdict(j, j.start(round)), `${j.id} ${round}`).not.toBe('fixed')
})

/* The network. */

const wide = (o: { dbSource?: string; ssh?: string; nat?: string; dbPublic?: string; webPorts?: string } = {}) => `
VPC=$(aws ec2 create-vpc --cidr-block 10.20.0.0/16 --query Vpc.VpcId --output text)
PUB=$(aws ec2 create-subnet --vpc-id $VPC --cidr-block 10.20.1.0/24 --query Subnet.SubnetId --output text)
PRIV=$(aws ec2 create-subnet --vpc-id $VPC --cidr-block 10.20.2.0/24 --query 'Subnet.SubnetId' --output text)
IGW=$(aws ec2 create-internet-gateway --query InternetGateway.InternetGatewayId --output text)
aws ec2 attach-internet-gateway --internet-gateway-id $IGW --vpc-id $VPC
RT=$(aws ec2 create-route-table --vpc-id $VPC --query RouteTable.RouteTableId --output text)
aws ec2 create-route --route-table-id $RT --destination-cidr-block 0.0.0.0/0 --gateway-id $IGW
aws ec2 associate-route-table --route-table-id $RT --subnet-id $PUB
EIP=$(aws ec2 allocate-address --domain vpc --query AllocationId --output text)
NAT=$(aws ec2 create-nat-gateway --subnet-id ${o.nat ?? '$PUB'} --allocation-id $EIP --query NatGateway.NatGatewayId --output text)
aws ec2 wait nat-gateway-available --nat-gateway-ids $NAT
MAIN=$(aws ec2 describe-route-tables --filters Name=vpc-id,Values=$VPC Name=association.main,Values=true --query 'RouteTables[0].RouteTableId' --output text)
aws ec2 create-route --route-table-id $MAIN --destination-cidr-block 0.0.0.0/0 --nat-gateway-id $NAT
WEB=$(aws ec2 create-security-group --group-name web --description "Shop site" --vpc-id $VPC --query GroupId --output text)
DB=$(aws ec2 create-security-group --group-name db --description "Shop database" --vpc-id $VPC --query GroupId --output text)
aws ec2 authorize-security-group-ingress --group-id $WEB --protocol tcp --port ${o.webPorts ?? '80'} --cidr 0.0.0.0/0
aws ec2 authorize-security-group-ingress --group-id $WEB --protocol tcp --port 22 --cidr ${o.ssh ?? '203.0.113.40/32'}
aws ec2 authorize-security-group-ingress --group-id $DB --protocol tcp --port 5432 ${o.dbSource ?? '--source-group $WEB'}
aws ec2 authorize-security-group-ingress --group-id $DB --protocol tcp --port 22 --source-group $WEB
WAMI=$(aws ec2 describe-images --owners self --filters 'Name=name,Values=shop-web*' --query 'Images[0].ImageId' --output text)
DAMI=$(aws ec2 describe-images --owners self --query "Images[?starts_with(Name, 'shop-db')].ImageId" --output text)
aws ec2 run-instances --image-id $WAMI --instance-type t3.micro --key-name office --subnet-id $PUB --security-group-ids $WEB \\
  --associate-public-ip-address --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=shop-web}]'
aws ec2 run-instances --image-id $DAMI --instance-type t3.micro --key-name office --subnet-id $PRIV --security-group-ids $DB ${o.dbPublic ?? ''} --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=shop-db}]'
`
test('network: by the book, then seen from every side', () => {
  const { session } = solves('network', wide())
  const web = named(session.desk.cloud, 'shop-web')!.publicIp!, db = named(session.desk.cloud, 'shop-db')!.privateIp
  const seen = typed('network', `curl -s http://${web}
nc -zv ${web} 22
nc -zv -w 3 ${web} 5432
ssh -J ec2-user@${web} ec2-user@${db} hostname
ssh -A ec2-user@${web}
nc -zv ${db} 5432
nc -zv ${db} 80
curl -s -o /dev/null -w '%{http_code}\\n' localhost
ssh ${db}
sudo dnf check-update
aws s3 ls
exit
exit
hostname`, 0, session)
  expect(seen.out).toContain('214 bikes in stock')
  expect(seen.out).toContain('Connection to ' + db + ' 5432 port [tcp/postgresql] succeeded!')
  expect(seen.out).toMatch(new RegExp(`${db} port 80 \\(tcp\\) timed out`))
  expect(seen.out).toMatch(new RegExp(`${web} port 5432 \\(tcp\\) timed out`))
  expect(seen.out).toContain('Last metadata expiration check')
  expect(seen.out).toContain('Unable to locate credentials')
  expect(seen.out).toContain(`ip-${db.replaceAll('.', '-')}.eu-west-2.compute.internal`)
  expect(seen.out.split('\n').at(-1)).toBe('laptop')
  expect(prompt(seen.session)).toBe('you@laptop:~$')
})
test('network: addresses instead of groups, an Elastic IP and a default group that lets nothing in', () => {
  const { session } = typed('network', wide({ dbSource: '--cidr 10.20.1.10/32' }).replace('--port 22 --source-group $WEB', '--port 22 --cidr 10.20.1.10/32').replace('--associate-public-ip-address', '--private-ip-address 10.20.1.10'))
  const done = typed('network', `ID=$(aws ec2 describe-instances --filters Name=tag:Name,Values=shop-web --query 'Reservations[].Instances[].InstanceId' --output text)
IP=$(aws ec2 allocate-address --query AllocationId --output text)
aws ec2 associate-address --instance-id $ID --allocation-id $IP`, 0, session)
  expect(done.failed).toEqual([])
})
test('network: half-right ways', () => {
  falls('network', wide({ dbSource: '--cidr 10.20.0.0/16' }), [/Only shop-web/])
  falls('network', wide({ dbSource: '--cidr 0.0.0.0/0' }), [/Only shop-web/])
  falls('network', wide({ ssh: '0.0.0.0/0' }), [/Strangers/])
  falls('network', wide({ ssh: '203.0.113.0/24' }), [/Strangers/])
  falls('network', wide({ webPorts: '0-65535' }), [/Strangers/])
  falls('network', wide({ webPorts: '80-90' }), [/Strangers/])
  falls('network', wide({ nat: '$PRIV' }), [/updates/])
  // The database in the public subnet, with an address of its own.
  falls('network', wide({ dbPublic: '--associate-public-ip-address' }).replace('--subnet-id $PRIV', '--subnet-id $PUB'), [/cannot be reached from the internet/])
})

/* The repair. */

const id = (kind: string, filter: string, query: string) => `$(aws ec2 describe-${kind} --filters ${filter} --query '${query}' --output text)`
const DB = `DB=${id('security-groups', 'Name=group-name,Values=booking-db', 'SecurityGroups[0].GroupId')}`, WEB = `WEB=${id('security-groups', 'Name=group-name,Values=booking-web', 'SecurityGroups[0].GroupId')}`
const acl = (name: string) => `ACL=${id('network-acls', `Name=tag:Name,Values=${name}`, 'NetworkAcls[0].NetworkAclId')}`
const reply = `${acl('front')}
aws ec2 replace-network-acl-entry --network-acl-id $ACL --egress --rule-number 110 --protocol tcp --port-range From=1024,To=65535 --cidr-block 0.0.0.0/0 --rule-action allow`
const letWeb = `${DB}
${WEB}
aws ec2 authorize-security-group-ingress --group-id $DB --protocol tcp --port 5432 --source-group $WEB`
const table = `RT=${id('route-tables', 'Name=tag:Name,Values=front', 'RouteTables[0].RouteTableId')}
SUB=${id('subnets', 'Name=tag:Name,Values=front', 'Subnets[0].SubnetId')}
aws ec2 associate-route-table --route-table-id $RT --subnet-id $SUB`
const newNat = `SUB=${id('subnets', 'Name=tag:Name,Values=front', 'Subnets[0].SubnetId')}
RT=${id('route-tables', 'Name=tag:Name,Values=back', 'RouteTables[0].RouteTableId')}
NAT=$(aws ec2 create-nat-gateway --subnet-id $SUB --allocation-id $(aws ec2 allocate-address --query AllocationId --output text) --query NatGateway.NatGatewayId --output text)
aws ec2 replace-route --route-table-id $RT --destination-cidr-block 0.0.0.0/0 --nat-gateway-id $NAT`
const noRefusal = `${acl('back')}
aws ec2 delete-network-acl-entry --network-acl-id $ACL --ingress --rule-number 90`

test('repair: each set of faults has its own repair', () => {
  solves('repair', `${reply}\n${letWeb}`, 0)
  solves('repair', `${table}\n${letWeb}`, 1)
  solves('repair', `${newNat}\n${noRefusal}`, 2)
  // The fourth start is the first again.
  solves('repair', `${reply}\n${letWeb}`, 3)
})
test('repair: other ways', () => {
  // An extra entry instead of a changed one, and the server put in the group that is let in.
  const old = `ID=${id('instances', 'Name=tag:Name,Values=booking-web', 'Reservations[0].Instances[0].InstanceId')}
OLD=${id('security-groups', 'Name=group-name,Values=booking-web-old', 'SecurityGroups[0].GroupId')}
${WEB}
aws ec2 modify-instance-attribute --instance-id $ID --groups $WEB $OLD`
  solves('repair', `${acl('front')}
aws ec2 create-network-acl-entry --network-acl-id $ACL --egress --rule-number 200 --protocol 6 --port-range From=1024,To=65535 --cidr-block 0.0.0.0/0 --rule-action allow
${old}`, 0)
  // The lost route put in the main table instead.
  solves('repair', `RT=${id('route-tables', 'Name=association.main,Values=true', 'RouteTables[0].RouteTableId')}
aws ec2 create-route --route-table-id $RT --destination-cidr-block 0.0.0.0/0 --gateway-id ${id('internet-gateways', 'Name=tag:Name,Values=tidemill', 'InternetGateways[0].InternetGatewayId')}
${letWeb}`, 1)
})
test('repair: half-right ways', () => {
  // One of the two faults.
  expect(typed('repair', reply, 0).how).toBe('broken')
  expect(typed('repair', letWeb, 1).how).toBe('broken')
  falls('repair', noRefusal, [/updates/], 2)
  // Replies for some customers only: a Windows PC uses higher ports.
  expect(typed('repair', `${reply.replace('65535', '49000')}\n${letWeb}`, 0).failed.some((f) => /Customers/.test(f))).toBe(true)
  // The database open to the whole network.
  falls('repair', `${reply}\n${DB}\naws ec2 authorize-security-group-ingress --group-id $DB --protocol tcp --port 5432 --cidr 10.40.0.0/16`, [/Only booking-web/], 0)
  // The ACL that lets everything through.
  falls('repair', `${letWeb}
DEF=${id('network-acls', 'Name=default,Values=true', 'NetworkAcls[0].NetworkAclId')}
AS=$(aws ec2 describe-network-acls --filters Name=tag:Name,Values=front --query 'NetworkAcls[0].Associations[0].NetworkAclAssociationId' --output text)
aws ec2 replace-network-acl-association --association-id $AS --network-acl-id $DEF`, [/ACLs still refuse/], 0)
  falls('repair', `${letWeb}
${acl('front')}
aws ec2 create-network-acl-entry --network-acl-id $ACL --egress --rule-number 1 --protocol -1 --cidr-block 0.0.0.0/0 --rule-action allow
aws ec2 create-network-acl-entry --network-acl-id $ACL --ingress --rule-number 1 --protocol -1 --cidr-block 0.0.0.0/0 --rule-action allow`, [/ACLs still refuse/], 0)
})

/* The role. */

const policy = (o: { read?: string; list?: string; condition?: string; write?: string; more?: string } = {}) => `cat > policy.json <<'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "${o.list ?? 'arn:aws:s3:::fernside-orders'}"${o.condition ?? ', "Condition": { "StringLike": { "s3:prefix": "daily/*" } }'} },
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::fernside-reports", "Condition": { "StringEquals": { "s3:prefix": "nightly/" } } },
    { "Effect": "Allow", "Action": "s3:GetObject", "Resource": "${o.read ?? 'arn:aws:s3:::fernside-orders/daily/*'}" },
    { "Effect": "Allow", "Action": ${o.write ?? '"s3:PutObject"'}, "Resource": "arn:aws:s3:::fernside-reports/nightly/*" }${o.more ?? ''}
  ]
}
EOF`
const detach = 'aws iam detach-role-policy --role-name nightly-report --policy-arn arn:aws:iam::aws:policy/AdministratorAccess'
const clean = `${detach}\naws iam delete-role-policy --role-name nightly-report --policy-name first-test`
const put = 'aws iam put-role-policy --role-name nightly-report --policy-name report --policy-document file://policy.json'
test('role: a policy in the role, and a policy of its own', () => {
  const { session } = solves('role', `${policy()}\n${put}\n${clean}`)
  const run = typed('role', `ssh ec2-user@${named(session.desk.cloud, 'report')!.publicIp}
aws sts get-caller-identity
./nightly-report.sh
aws s3 cp s3://fernside-orders/cards/2026-12.csv .
aws s3 ls s3://fernside-orders/`, 0, session)
  expect(run.out).toContain('assumed-role/nightly-report/i-')
  expect(run.out).toContain('Report filed.')
  expect(run.out).toContain('fatal error: An error occurred (403) when calling the HeadObject operation: Forbidden')
  expect(run.out).toMatch(/AccessDenied\) when calling the ListObjectsV2/)
  expect(run.failed).toEqual([])
  solves('role', `${policy()}
ARN=$(aws iam create-policy --policy-name report --policy-document file://policy.json --query Policy.Arn --output text)
aws iam attach-role-policy --role-name nightly-report --policy-arn $ARN
${clean}`)
})
test('role: a new role for the server', () => {
  solves('role', `${policy()}
aws iam get-role --role-name nightly-report --query Role.AssumeRolePolicyDocument > trust.json
aws iam create-role --role-name report-only --assume-role-policy-document file://trust.json
aws iam put-role-policy --role-name report-only --policy-name report --policy-document file://policy.json
aws iam create-instance-profile --instance-profile-name report-only
aws iam add-role-to-instance-profile --instance-profile-name report-only --role-name report-only
AS=$(aws ec2 describe-iam-instance-profile-associations --query 'IamInstanceProfileAssociations[0].AssociationId' --output text)
aws ec2 replace-iam-instance-profile-association --association-id $AS --iam-instance-profile Name=report-only
${clean}`)
})
test('role: half-right ways', () => {
  falls('role', `${policy()}\n${put}\n${detach}`, [/read other/, /names of other/, /change or delete/, /no rights over/])
  falls('role', clean, [/report runs/])
  falls('role', `${policy({ condition: '' })}\n${put}\n${clean}`, [/names of other/])
  falls('role', `${policy({ condition: ', "Condition": { "StringLike": { "s3:prefix": "daily*" } }' })}\n${put}\n${clean}`, [/names of other/])
  falls('role', `${policy({ read: 'arn:aws:s3:::fernside-orders/*' })}\n${put}\n${clean}`, [/read other/])
  falls('role', `${policy({ read: 'arn:aws:s3:::fernside-orders/daily*' })}\n${put}\n${clean}`, [/read other/])
  falls('role', `${policy({ read: 'arn:aws:s3:::fernside-orders' })}\n${put}\n${clean}`, [/report runs/])
  falls('role', `${policy({ write: '["s3:PutObject", "s3:DeleteObject"]' })}\n${put}\n${clean}`, [/change or delete/])
  falls('role', `${policy({ more: ',\n{ "Effect": "Allow", "Action": "iam:*", "Resource": "*" }' })}\n${put}\n${clean}`, [/no rights over/])
})

/* The brochures. */

const bucketPolicy = (o: { resource?: string; condition?: string; principal?: string; more?: string } = {}) => `ARN=$(aws cloudfront list-distributions --query "DistributionList.Items[?Aliases.Items[0]=='brochures.larkfield.example'].ARN" --output text)
cat > bucket.json <<EOF
{ "Version": "2012-10-17", "Statement": [{ "Sid": "Site", "Effect": "Allow", "Principal": ${o.principal ?? '{ "Service": "cloudfront.amazonaws.com" }'}, "Action": "s3:GetObject",
  "Resource": "arn:aws:s3:::larkfield-brochures/${o.resource ?? 'published/*'}"${o.condition ?? ', "Condition": { "StringEquals": { "AWS:SourceArn": "$ARN" } }'} }${o.more ?? ''}] }
EOF
aws s3api put-bucket-policy --bucket larkfield-brochures --policy file://bucket.json`
const block = 'aws s3api put-public-access-block --bucket larkfield-brochures --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true'
test('brochures: policy and block, and a refusal for the drafts', () => {
  const { session } = solves('brochures', `${bucketPolicy()}\n${block}`)
  const seen = typed('brochures', `curl -s https://brochures.larkfield.example/published/roses.pdf
curl -s -o /dev/null -w '%{http_code}\\n' https://brochures.larkfield.example/drafts/summer-2027.pdf
curl -I https://larkfield-brochures.s3.eu-west-2.amazonaws.com/published/roses.pdf`, 0, session)
  expect(seen.out).toMatch(/roses\n403\nHTTP\/1.1 403 Forbidden/)
  // Everything for the site, with the drafts taken out again.
  solves('brochures', `${bucketPolicy({ resource: '*', more: ',\n{ "Effect": "Deny", "Principal": { "Service": "cloudfront.amazonaws.com" }, "Action": "s3:GetObject", "Resource": "arn:aws:s3:::larkfield-brochures/drafts/*" }' })}\n${block}`)
})
test('brochures: half-right ways', () => {
  // The block alone: S3 still lets AWS's own services through, so the old policy goes on giving CloudFront everything.
  falls('brochures', block, [/drafts do not/, /Only this distribution/])
  falls('brochures', bucketPolicy(), [/Block Public Access/])
  falls('brochures', `${bucketPolicy({ resource: '*' })}\n${block}`, [/drafts do not/])
  falls('brochures', `${bucketPolicy({ condition: '' })}\n${block}`, [/Only this distribution/])
  falls('brochures', `${bucketPolicy({ condition: ', "Condition": { "StringLike": { "AWS:SourceArn": "arn:aws:cloudfront::*" } }' })}\n${block}`, [/Only this distribution/])
  falls('brochures', `aws s3api delete-bucket-policy --bucket larkfield-brochures\n${block}`, [/Customers/])
  // A refusal for everyone also shuts out the design team.
  falls('brochures', `${bucketPolicy({ more: ',\n{ "Effect": "Deny", "Principal": "*", "Action": "s3:*", "Resource": "arn:aws:s3:::larkfield-brochures/drafts/*" }' })}\n${block}`, [/design team/])
})

/* The parts under the jobs. */

test('the account is plain data, and the operations work without the command line', () => {
  const cloud = empty(), admin = { kind: 'admin' as const }
  const made = call(cloud, admin, 'ec2', 'CreateVpc', { CidrBlock: '10.0.0.0/16' })
  expect((made!.Vpc as { VpcId: string }).VpcId).toMatch(/^vpc-0[0-9a-f]{16}$/)
  for (const j of jobs) { const desk = j.start(0); expect(JSON.parse(JSON.stringify(desk))).toEqual(desk) }
})
test('a network ACL does not remember, a security group does', () => {
  const { cloud } = job('repair').start(2), web = named(cloud, 'booking-web')!
  expect(reach(cloud, '192.0.2.55', web.publicIp!, 80).open).toBe(true)
  // No rule of the group lets the answer out, and it leaves all the same.
  for (const g of cloud.groups.filter((x) => web.groups.includes(x.id))) g.rules = g.rules.filter((r) => !r.egress)
  expect(reach(cloud, '192.0.2.55', web.publicIp!, 80).open).toBe(true)
  const acl = cloud.acls.find((a) => a.associations.some((x) => x.subnet === web.subnet))!
  acl.entries = acl.entries.filter((e) => !e.egress)
  expect(reach(cloud, '192.0.2.55', web.publicIp!, 80).open).toBe(false)
})
test('the terminal reads a line as Bash does', () => {
  const s = newSession(job('network').start(0)), say = (text: string) => typed('network', text, 0, s).out
  expect(say('A="two  words"; echo $A; echo "$A"')).toBe('two words\ntwo  words')
  expect(say("echo '$HOME' \"a\\\"b\" c\\ d")).toBe('$HOME a"b c d')
  expect(say('echo one && false || echo two; echo $?')).toBe('one\ntwo\n0')
  expect(say('printf "b\\na\\n" > f.txt\nsort < f.txt | head -n 1\nwc -l f.txt')).toBe('a\n2 f.txt')
  expect(say('echo a \\\nb')).toBe('a b')
  expect(say('nope')).toBe('-bash: nope: command not found')
  expect(say('cat gone.txt 2>/dev/null || echo none')).toBe('none')
  expect(say('echo "it\nis"')).toBe('it\nis')
  expect(say('| wc')).toContain('syntax error')
  expect(say('X=1; cat <<EOF\nv $X\nEOF')).toBe('v 1')
  // The value in front counts for what the command does, not for its own words, and is gone after it.
  expect(say('X=1; X=2 echo $X; echo $X')).toBe('1\n1')
})

/* Nobody can say who did it. */

const LOGS = 'fernside-record-111122223333'
const trailBucket = () => {
  const only = '"aws:SourceArn": "arn:aws:cloudtrail:eu-west-2:111122223333:trail/record"'
  return `cat > bucket.json <<'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Principal": { "Service": "cloudtrail.amazonaws.com" }, "Action": "s3:GetBucketAcl", "Resource": "arn:aws:s3:::${LOGS}", "Condition": { "StringEquals": { ${only} } } },
    { "Effect": "Allow", "Principal": { "Service": "cloudtrail.amazonaws.com" }, "Action": "s3:PutObject", "Resource": "arn:aws:s3:::${LOGS}/AWSLogs/111122223333/*", "Condition": { "StringEquals": { "s3:x-amz-acl": "bucket-owner-full-control", ${only} } } }
  ]
}
EOF
aws s3 mb s3://${LOGS}
aws s3api put-bucket-policy --bucket ${LOGS} --policy file://bucket.json`
}
const trail = (flags = '--is-multi-region-trail --enable-log-file-validation') => `${trailBucket()}
aws cloudtrail create-trail --name record --s3-bucket-name ${LOGS} ${flags}
aws cloudtrail start-logging --name record`
const stolen = `aws ec2 revoke-security-group-ingress --group-id $(aws ec2 describe-security-groups --filters Name=group-name,Values=stock --query 'SecurityGroups[0].GroupId' --output text) --protocol tcp --port 22 --cidr 0.0.0.0/0
aws iam update-access-key --user-name deploy-bot --access-key-id AKIAT8KD3MWQ6LHB2RVE --status Inactive`
const contain = `${stolen}
aws iam delete-access-key --user-name sam --access-key-id AKIAQ4ZP7HNC5XBD9SWF
aws iam create-access-key --user-name deploy-bot`
const topic = `TOPIC=$(aws sns create-topic --name security-alerts --query TopicArn --output text)
aws sns subscribe --topic-arn $TOPIC --protocol email --notification-endpoint security@fernside.example`
const allow = `cat > topic.json <<'EOF'
{ "Version": "2012-10-17", "Statement": [ { "Effect": "Allow", "Principal": { "Service": "events.amazonaws.com" }, "Action": "sns:Publish", "Resource": "arn:aws:sns:eu-west-2:111122223333:security-alerts" } ] }
EOF
aws sns set-topic-attributes --topic-arn $TOPIC --attribute-name Policy --attribute-value file://topic.json`
const EVERY = '"AuthorizeSecurityGroupIngress", "StopLogging", "DeleteTrail", "UpdateTrail"'
const rule = (names = EVERY) => `cat > pattern.json <<'EOF'
{ "detail-type": ["AWS API Call via CloudTrail"], "detail": { "eventName": [${names}] } }
EOF
aws events put-rule --name watch --event-pattern file://pattern.json
aws events put-targets --rule watch --targets Id=mail,Arn=$TOPIC`
const wrong = /An error occurred|not simulated|command not found|Unknown options|Error parsing|syntax error/
/** Opens the confirmation mail and follows its link. */
function confirm(from: Session) {
  const read = typed('audit', 'mail 1', 0, from)
  return typed('audit', `curl "${/https:\S+ConfirmSubscription\S+/.exec(read.out)![0]}"`, 0, read.session)
}
const alerted = (o: { first?: string; names?: string; flags?: string; topicAllows?: boolean } = {}) => {
  const set = typed('audit', [o.first ?? contain, trail(o.flags), topic, ...(o.topicAllows === false ? [] : [allow]), rule(o.names)].join('\n'))
  expect(set.out).not.toMatch(wrong)
  return set
}
const fails = (result: { failed: string[] }, ...names: RegExp[]) => {
  for (const name of names) expect(result.failed.some((f) => name.test(f)), `${name} should fail, failed: ${result.failed.join(' | ') || 'nothing'}`).toBe(true)
  expect(result.failed.length, result.failed.join(' | ')).toBe(names.length)
}

test('audit: the history leads from the change to the keys', () => {
  const found = typed('audit', `aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventName,AttributeValue=AuthorizeSecurityGroupIngress --query 'Events[].[EventTime,Username,AccessKeyId]' --output text
aws cloudtrail lookup-events --lookup-attributes AttributeKey=AccessKeyId,AttributeValue=AKIAT8KD3MWQ6LHB2RVE --region us-east-1 --query 'Events[].CloudTrailEvent' --output text
aws cloudtrail lookup-events --region us-west-1`)
  expect(found.out).toContain('AKIAT8KD3MWQ6LHB2RVE')
  expect(found.out).toContain('"eventName":"CreateAccessKey"')
  expect(found.out).toContain('"userName":"sam"')
  expect(found.out).toContain('not simulated')
})
test('audit: with an EventBridge rule', () => {
  const done = confirm(alerted().session)
  expect(done.failed).toEqual([])
  const seen = typed('audit', `aws ec2 authorize-security-group-ingress --group-id $(aws ec2 describe-security-groups --filters Name=group-name,Values=stock --query 'SecurityGroups[0].GroupId' --output text) --protocol tcp --port 443 --cidr 0.0.0.0/0
mail
aws s3 ls s3://${LOGS} --recursive`, 0, done.session)
  expect(seen.out).toContain('AWS Notification Message')
  expect(seen.out).toMatch(/AWSLogs\/111122223333\/CloudTrail\/eu-west-2\//)
})
test('audit: with a log group, a metric filter and an alarm', () => {
  const set = typed('audit', `${contain}\n${trail()}\n${topic}
aws logs create-log-group --log-group-name cloudtrail
cat > trust.json <<'EOF'
{ "Version": "2012-10-17", "Statement": [ { "Effect": "Allow", "Principal": { "Service": "cloudtrail.amazonaws.com" }, "Action": "sts:AssumeRole" } ] }
EOF
cat > write.json <<'EOF'
{ "Version": "2012-10-17", "Statement": [ { "Effect": "Allow", "Action": ["logs:CreateLogStream", "logs:PutLogEvents"], "Resource": "arn:aws:logs:eu-west-2:111122223333:log-group:cloudtrail:log-stream:*" } ] }
EOF
ROLE=$(aws iam create-role --role-name trail-logs --assume-role-policy-document file://trust.json --query Role.Arn --output text)
aws iam put-role-policy --role-name trail-logs --policy-name write --policy-document file://write.json
aws cloudtrail update-trail --name record --cloud-watch-logs-log-group-arn 'arn:aws:logs:eu-west-2:111122223333:log-group:cloudtrail:*' --cloud-watch-logs-role-arn $ROLE
aws logs put-metric-filter --log-group-name cloudtrail --filter-name watch --filter-pattern '{ ($.eventName = AuthorizeSecurityGroupIngress) || ($.eventName = StopLogging) || ($.eventName = DeleteTrail) || ($.eventName = UpdateTrail) }' --metric-transformations metricName=Watched,metricNamespace=Fernside,metricValue=1
aws cloudwatch put-metric-alarm --alarm-name watched --metric-name Watched --namespace Fernside --statistic Sum --period 300 --threshold 1 --comparison-operator GreaterThanOrEqualToThreshold --evaluation-periods 1 --alarm-actions $TOPIC`)
  expect(set.out).not.toMatch(wrong)
  expect(confirm(set.session).failed).toEqual([])
})
test('audit: half-right ways', () => {
  // The link was never followed, so nothing is sent.
  fails(alerted(), /security group is opened/, /stopped, deleted/)
  // The topic does not let EventBridge publish.
  fails(confirm(alerted({ topicAllows: false }).session), /security group is opened/, /stopped, deleted/)
  fails(confirm(alerted({ names: '"StopLogging", "DeleteTrail", "UpdateTrail"' }).session), /security group is opened/)
  fails(confirm(alerted({ names: '"AuthorizeSecurityGroupIngress", "StopLogging"' }).session), /stopped, deleted/)
  fails(confirm(alerted({ names: '{ "prefix": "" }' }).session), /Ordinary work/)
  fails(confirm(alerted({ flags: '--enable-log-file-validation' }).session), /every region/, /altered log/)
  fails(confirm(alerted({ flags: '--is-multi-region-trail' }).session), /altered log/)
  // Only the key that was seen at the rule.
  fails(confirm(alerted({ first: `${stolen}\naws iam create-access-key --user-name deploy-bot` }).session), /cannot sign in/)
  const done = confirm(alerted().session).session
  fails(typed('audit', 'aws iam update-access-key --user-name sam --access-key-id AKIAJ7FHC2P9VQZ4EN6D --status Inactive', 0, done), /carry on/)
})
test('audit: what AWS refuses', () => {
  const said = typed('audit', `aws s3 mb s3://${LOGS}
aws cloudtrail create-trail --name record --s3-bucket-name ${LOGS}
aws cloudtrail create-trail --name record --s3-bucket-name no-such-bucket-here
aws cloudtrail start-logging --name other
aws iam update-access-key --access-key-id AKIAT8KD3MWQ6LHB2RVE --status Inactive
aws events put-rule --name x --event-pattern '{"detail": {"eventName": "StopLogging"}}'`).out
  for (const code of ['InsufficientS3BucketPolicyException', 'S3BucketDoesNotExistException', 'TrailNotFoundException', 'NoSuchEntity', 'InvalidEventPatternException']) expect(said).toContain(code)
})

/* The password in the script. */

const role_ = (resources: { secret?: string; key?: string } = {}) => `cat > read.json <<'EOF'
{ "Version": "2012-10-17", "Statement": [
  { "Effect": "Allow", "Action": "secretsmanager:GetSecretValue", "Resource": "${resources.secret ?? 'arn:aws:secretsmanager:eu-west-2:111122223333:secret:orders-db-??????'}" },
  { "Effect": "Allow", "Action": "kms:Decrypt", "Resource": "${resources.key ?? '*'}" } ] }
EOF
aws iam put-role-policy --role-name orders-app --policy-name read --policy-document file://read.json`
const store = (o: { length?: number; key?: boolean } = {}) => `KEY=$(aws kms create-key --query KeyMetadata.KeyId --output text)
aws kms enable-key-rotation --key-id $KEY
NEW=$(aws secretsmanager get-random-password --password-length ${o.length ?? 32} --exclude-punctuation --query RandomPassword --output text)
aws secretsmanager create-secret --name orders-db --secret-string $NEW ${o.key === false ? '' : '--kms-key-id $KEY'}`
const shut = 'aws iam delete-role-policy --role-name marketing-site --policy-name newsletter'
/** On the server: teach the database the new password, and make the script ask for it. */
function onServer(from: Session, o: { keepOld?: boolean; change?: boolean } = {}) {
  const password = from.vars.NEW, server = named(from.desk.cloud, 'orders')!, db = named(from.desk.cloud, 'orders-db')!.privateIp
  const inside = typed('secrets', `ssh ec2-user@${server.publicIp}
${o.change === false ? '' : `PGPASSWORD=Tandem-2021-fx psql -h ${db} -U orders -d shop -c "ALTER USER orders PASSWORD '${password}'"`}
cat > waiting-orders.sh <<'EOF'
#!/bin/bash
set -e
export PGPASSWORD=$(aws secretsmanager get-secret-value --secret-id orders-db --query SecretString --output text)
psql -h ${db} -U orders -d shop -c "SELECT count(*) FROM orders WHERE state = 'waiting';"
EOF
${o.keepOld ? '' : 'rm waiting-orders.sh.old'}
exit
aws s3 rm s3://fernside-releases/orders/settings.txt`, 0, from)
  return inside
}
const moved = (o: Parameters<typeof store>[0] & Parameters<typeof onServer>[1] & { policy?: string; shut?: boolean } = {}) => {
  const first = typed('secrets', [store(o), o.policy ?? role_(), ...(o.shut === false ? [] : [shut])].join('\n'))
  expect(first.out).not.toMatch(wrong)
  return onServer(first.session, o)
}

test('secrets: moved, renewed and closed', () => {
  const done = moved()
  expect(done.out).not.toMatch(wrong)
  expect(done.failed).toEqual([])
  const seen = typed('secrets', `ssh ec2-user@${named(done.session.desk.cloud, 'orders')!.publicIp}
./waiting-orders.sh
aws secretsmanager get-secret-value --secret-id payroll-bank-token
aws secretsmanager list-secrets`, 0, done.session)
  expect(seen.out).toContain('     7')
  expect(seen.out).toContain('AccessDeniedException')
})
test('secrets: a key policy in place of touching the other role', () => {
  const first = typed('secrets', `${store()}\n${role_()}
cat > key.json <<EOF
{ "Version": "2012-10-17", "Statement": [
  { "Effect": "Allow", "Principal": { "AWS": "arn:aws:iam::111122223333:user/you" }, "Action": "kms:*", "Resource": "*" },
  { "Effect": "Allow", "Principal": { "AWS": "arn:aws:iam::111122223333:role/orders-app" }, "Action": "kms:Decrypt", "Resource": "*" } ] }
EOF
aws kms put-key-policy --key-id $KEY --policy-name default --policy file://key.json`)
  expect(first.out).not.toMatch(wrong)
  expect(onServer(first.session).failed).toEqual([])
})
test('secrets: half-right ways', () => {
  const only = (result: { failed: string[] }, ...names: RegExp[]) => {
    for (const name of names) expect(result.failed.some((f) => name.test(f)), `${name}: ${result.failed.join(' | ')}`).toBe(true)
    expect(result.failed.length, result.failed.join(' | ')).toBe(names.length)
  }
  only(moved({ shut: false }), /No other role/)
  only(moved({ keepOld: true }), /No password lies/)
  only(moved({ length: 12 }), /new, long password/)
  // The secret changed and the database did not: neither the script nor the checks that need the password pass.
  expect(moved({ change: false }).failed).toContain('The script on orders still prints the count')
  only(moved({ key: false }), /under your own key/, /renews itself/)
  only(moved({ policy: role_({ secret: '*' }) }), /no more than it needs/)
  // The ARN without the six characters that AWS adds.
  only(moved({ policy: role_({ secret: 'arn:aws:secretsmanager:eu-west-2:111122223333:secret:orders-db' }) }), /still prints the count/)
})
test('secrets: a key policy that would lock you out is refused', () => {
  const said = typed('secrets', `KEY=$(aws kms create-key --query KeyMetadata.KeyId --output text)
aws kms put-key-policy --key-id $KEY --policy-name default --policy '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"AWS":"arn:aws:iam::111122223333:role/orders-app"},"Action":"kms:*","Resource":"*"}]}'`).out
  expect(said).toContain('MalformedPolicyDocumentException')
})
