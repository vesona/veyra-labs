"""Writes web/src/cloud/shapes.json: the parameters of the AWS commands that the practice cloud answers, taken from the
models that the AWS command line itself is built on (botocore, Apache 2.0). Run it after adding a command to OPERATIONS:

    pip install botocore && python tools/aws-shapes.py

Only the parameters listed here are read by the practice cloud. The names of the others are kept, so that a real one
that is not simulated is told apart from a mistyped one.
"""
import json
import pathlib
from botocore import xform_name
from botocore.session import get_session

EC2 = """
DescribeAvailabilityZones: Filters ZoneNames
CreateVpc: CidrBlock TagSpecifications
DeleteVpc: VpcId
DescribeVpcs: Filters VpcIds
ModifyVpcAttribute: VpcId EnableDnsHostnames EnableDnsSupport
CreateSubnet: VpcId CidrBlock AvailabilityZone TagSpecifications
DeleteSubnet: SubnetId
DescribeSubnets: Filters SubnetIds
ModifySubnetAttribute: SubnetId MapPublicIpOnLaunch
CreateInternetGateway: TagSpecifications
AttachInternetGateway: InternetGatewayId VpcId
DetachInternetGateway: InternetGatewayId VpcId
DeleteInternetGateway: InternetGatewayId
DescribeInternetGateways: Filters InternetGatewayIds
AllocateAddress: Domain TagSpecifications
AssociateAddress: AllocationId InstanceId AllowReassociation
DisassociateAddress: AssociationId
ReleaseAddress: AllocationId
DescribeAddresses: Filters AllocationIds PublicIps
CreateNatGateway: SubnetId AllocationId ConnectivityType TagSpecifications
DeleteNatGateway: NatGatewayId
DescribeNatGateways: Filter NatGatewayIds
CreateRouteTable: VpcId TagSpecifications
DeleteRouteTable: RouteTableId
DescribeRouteTables: Filters RouteTableIds
CreateRoute: RouteTableId DestinationCidrBlock GatewayId NatGatewayId
ReplaceRoute: RouteTableId DestinationCidrBlock GatewayId NatGatewayId
DeleteRoute: RouteTableId DestinationCidrBlock
AssociateRouteTable: RouteTableId SubnetId
DisassociateRouteTable: AssociationId
ReplaceRouteTableAssociation: AssociationId RouteTableId
CreateSecurityGroup: GroupName Description VpcId TagSpecifications
DeleteSecurityGroup: GroupId
DescribeSecurityGroups: Filters GroupIds
DescribeSecurityGroupRules: Filters SecurityGroupRuleIds
AuthorizeSecurityGroupIngress: GroupId IpPermissions
AuthorizeSecurityGroupEgress: GroupId IpPermissions
RevokeSecurityGroupIngress: GroupId IpPermissions SecurityGroupRuleIds
RevokeSecurityGroupEgress: GroupId IpPermissions SecurityGroupRuleIds
CreateNetworkAcl: VpcId TagSpecifications
DeleteNetworkAcl: NetworkAclId
DescribeNetworkAcls: Filters NetworkAclIds
CreateNetworkAclEntry: NetworkAclId RuleNumber Protocol RuleAction Egress CidrBlock PortRange
ReplaceNetworkAclEntry: NetworkAclId RuleNumber Protocol RuleAction Egress CidrBlock PortRange
DeleteNetworkAclEntry: NetworkAclId RuleNumber Egress
ReplaceNetworkAclAssociation: AssociationId NetworkAclId
DescribeImages: Filters ImageIds Owners
DescribeKeyPairs: Filters KeyNames
RunInstances: ImageId InstanceType MinCount MaxCount KeyName SubnetId SecurityGroupIds PrivateIpAddress IamInstanceProfile TagSpecifications NetworkInterfaces
DescribeInstances: Filters InstanceIds
StartInstances: InstanceIds
StopInstances: InstanceIds
RebootInstances: InstanceIds
TerminateInstances: InstanceIds
ModifyInstanceAttribute: InstanceId Groups
AssociateIamInstanceProfile: IamInstanceProfile InstanceId
DisassociateIamInstanceProfile: AssociationId
ReplaceIamInstanceProfileAssociation: IamInstanceProfile AssociationId
DescribeIamInstanceProfileAssociations: Filters AssociationIds
CreateTags: Resources Tags
DeleteTags: Resources Tags
DescribeTags: Filters
"""
IAM = """
ListRoles: PathPrefix
GetRole: RoleName
CreateRole: RoleName AssumeRolePolicyDocument Description
DeleteRole: RoleName
UpdateAssumeRolePolicy: RoleName PolicyDocument
ListAttachedRolePolicies: RoleName
AttachRolePolicy: RoleName PolicyArn
DetachRolePolicy: RoleName PolicyArn
ListRolePolicies: RoleName
GetRolePolicy: RoleName PolicyName
PutRolePolicy: RoleName PolicyName PolicyDocument
DeleteRolePolicy: RoleName PolicyName
ListPolicies: Scope OnlyAttached
GetPolicy: PolicyArn
GetPolicyVersion: PolicyArn VersionId
ListPolicyVersions: PolicyArn
CreatePolicy: PolicyName PolicyDocument Description
CreatePolicyVersion: PolicyArn PolicyDocument SetAsDefault
SetDefaultPolicyVersion: PolicyArn VersionId
DeletePolicyVersion: PolicyArn VersionId
DeletePolicy: PolicyArn
ListInstanceProfiles:
GetInstanceProfile: InstanceProfileName
ListInstanceProfilesForRole: RoleName
CreateInstanceProfile: InstanceProfileName
DeleteInstanceProfile: InstanceProfileName
AddRoleToInstanceProfile: InstanceProfileName RoleName
RemoveRoleFromInstanceProfile: InstanceProfileName RoleName
SimulatePrincipalPolicy: PolicySourceArn ActionNames ResourceArns
ListUsers:
ListAccessKeys: UserName
GetAccessKeyLastUsed: AccessKeyId
CreateAccessKey: UserName
UpdateAccessKey: UserName AccessKeyId Status
DeleteAccessKey: UserName AccessKeyId
"""
S3 = """
ListBuckets:
CreateBucket: Bucket CreateBucketConfiguration
DeleteBucket: Bucket
HeadBucket: Bucket
GetBucketLocation: Bucket
ListObjectsV2: Bucket Prefix
HeadObject: Bucket Key
GetObject: Bucket Key
PutObject: Bucket Key Body ContentType
DeleteObject: Bucket Key
GetBucketPolicy: Bucket
PutBucketPolicy: Bucket Policy
DeleteBucketPolicy: Bucket
GetBucketPolicyStatus: Bucket
GetPublicAccessBlock: Bucket
PutPublicAccessBlock: Bucket PublicAccessBlockConfiguration
DeletePublicAccessBlock: Bucket
GetBucketOwnershipControls: Bucket
"""
CLOUDFRONT = """
ListDistributions:
GetDistribution: Id
GetOriginAccessControl: Id
ListOriginAccessControls:
"""
CLOUDTRAIL = """
CreateTrail: Name S3BucketName S3KeyPrefix IncludeGlobalServiceEvents IsMultiRegionTrail EnableLogFileValidation CloudWatchLogsLogGroupArn CloudWatchLogsRoleArn
UpdateTrail: Name S3BucketName S3KeyPrefix IncludeGlobalServiceEvents IsMultiRegionTrail EnableLogFileValidation CloudWatchLogsLogGroupArn CloudWatchLogsRoleArn
DeleteTrail: Name
DescribeTrails: trailNameList
GetTrail: Name
GetTrailStatus: Name
StartLogging: Name
StopLogging: Name
LookupEvents: LookupAttributes StartTime EndTime MaxResults
"""
EVENTS = """
PutRule: Name EventPattern State Description ScheduleExpression
PutTargets: Rule Targets
ListRules:
DescribeRule: Name
ListTargetsByRule: Rule
RemoveTargets: Rule Ids
EnableRule: Name
DisableRule: Name
DeleteRule: Name
TestEventPattern: EventPattern Event
"""
SNS = """
CreateTopic: Name
ListTopics:
DeleteTopic: TopicArn
Subscribe: TopicArn Protocol Endpoint
ConfirmSubscription: TopicArn Token
ListSubscriptions:
ListSubscriptionsByTopic: TopicArn
Unsubscribe: SubscriptionArn
GetTopicAttributes: TopicArn
SetTopicAttributes: TopicArn AttributeName AttributeValue
"""
LOGS = """
CreateLogGroup: logGroupName
DescribeLogGroups: logGroupNamePrefix
PutMetricFilter: logGroupName filterName filterPattern metricTransformations
DescribeMetricFilters: logGroupName
DeleteMetricFilter: logGroupName filterName
"""
CLOUDWATCH = """
PutMetricAlarm: AlarmName AlarmDescription ActionsEnabled AlarmActions MetricName Namespace Statistic Period EvaluationPeriods Threshold ComparisonOperator TreatMissingData
DescribeAlarms:
DeleteAlarms: AlarmNames
"""
KMS = """
CreateKey: Description Policy
ListKeys:
DescribeKey: KeyId
CreateAlias: AliasName TargetKeyId
ListAliases:
EnableKeyRotation: KeyId RotationPeriodInDays
GetKeyRotationStatus: KeyId
GetKeyPolicy: KeyId PolicyName
PutKeyPolicy: KeyId PolicyName Policy
"""
SECRETSMANAGER = """
CreateSecret: Name Description KmsKeyId SecretString
GetSecretValue: SecretId
PutSecretValue: SecretId SecretString
UpdateSecret: SecretId Description KmsKeyId SecretString
DescribeSecret: SecretId
ListSecrets:
GetRandomPassword: PasswordLength ExcludeCharacters ExcludeNumbers ExcludePunctuation
"""
STS = """
GetCallerIdentity:
"""
OPERATIONS = {"ec2": EC2, "iam": IAM, "s3api": S3, "cloudfront": CLOUDFRONT,
              "cloudtrail": CLOUDTRAIL, "events": EVENTS, "sns": SNS, "logs": LOGS, "cloudwatch": CLOUDWATCH,
              "kms": KMS, "secretsmanager": SECRETSMANAGER, "sts": STS}
FILE_IN = {"s3api": "s3"}


def shape_of(shape, depth=0):
    """The kind of a value: "string", "integer", "boolean", ["list", kind] or {"member": kind}."""
    kind = shape.type_name
    if kind == "list":
        return ["list", shape_of(shape.member, depth + 1)]
    if kind == "structure":
        return {name: shape_of(member, depth + 1) for name, member in shape.members.items()} if depth < 5 else "string"
    if kind == "map":
        return "string"
    return {"integer": "integer", "long": "integer", "boolean": "boolean"}.get(kind, "string")


def listed(text):
    for line in text.strip().splitlines():
        name, _, params = line.partition(":")
        yield name, params.split()


out = {}
session = get_session()
for service, text in OPERATIONS.items():
    model = session.get_service_model(FILE_IN.get(service, service))
    commands = out[service] = {}
    for name, wanted in listed(text):
        shape = model.operation_model(name).input_shape
        members = shape.members if shape else {}
        missing = [p for p in wanted if p not in members]
        if missing:
            raise SystemExit(f"{service} {name} has no {missing}")
        commands[xform_name(name, "-")] = {
            "op": name,
            "params": {p: shape_of(members[p]) for p in wanted},
            "required": [p for p in (shape.required_members if shape else []) if p in wanted],
            "others": [xform_name(p, "-") for p in members if p not in wanted],
        }

# Trimmed by hand: what a server's network card can be given here.
card = out["ec2"]["run-instances"]["params"]["NetworkInterfaces"][1]
out["ec2"]["run-instances"]["params"]["NetworkInterfaces"] = ["list", {k: card[k] for k in (
    "DeviceIndex", "SubnetId", "Groups", "AssociatePublicIpAddress", "PrivateIpAddress")}]
for side in ("ingress", "egress"):
    for verb in ("authorize", "revoke"):
        rule = out["ec2"][f"{verb}-security-group-{side}"]["params"]["IpPermissions"][1]
        for extra in ("Ipv6Ranges", "PrefixListIds"):
            rule.pop(extra, None)
        rule["UserIdGroupPairs"] = ["list", {"GroupId": "string", "Description": "string", "UserId": "string"}]

target = pathlib.Path(__file__).resolve().parent.parent / "web/src/cloud/shapes.json"
target.write_text("{\n" + ",\n".join(
    f' "{service}": {{\n' + ",\n".join(f'  "{command}": {json.dumps(spec, separators=(",", ":"))}' for command, spec in commands.items()) + "\n }"
    for service, commands in out.items()) + "\n}\n")
print(f"{sum(len(c) for c in out.values())} commands, {target.stat().st_size} bytes")
