/**
 * The folders and files Windows makes itself, with the owner and permission list each has after installation, as icacls
 * prints them. They are read only here. The lists of \Windows and \Program Files are the defaults the DISA Windows
 * Server 2025 STIG gives (V-278000, V-277999).
 */
const apps = (name: string) => [`APPLICATION PACKAGE AUTHORITY\\${name}:(RX)`, `APPLICATION PACKAGE AUTHORITY\\${name}:(OI)(CI)(IO)(GR,GE)`]
/** \Windows and \Program Files are set up alike. */
const programs = [
  'NT SERVICE\\TrustedInstaller:(F)', 'NT SERVICE\\TrustedInstaller:(CI)(IO)(F)',
  'NT AUTHORITY\\SYSTEM:(M)', 'NT AUTHORITY\\SYSTEM:(OI)(CI)(IO)(F)',
  'BUILTIN\\Administrators:(M)', 'BUILTIN\\Administrators:(OI)(CI)(IO)(F)',
  'BUILTIN\\Users:(RX)', 'BUILTIN\\Users:(OI)(CI)(IO)(GR,GE)',
  'CREATOR OWNER:(OI)(CI)(IO)(F)',
  ...apps('ALL APPLICATION PACKAGES'), ...apps('ALL RESTRICTED APPLICATION PACKAGES'),
]

export const systemPaths: Record<string, { owner: string; entries: string[] }> = {
  'C:\\Windows': { owner: 'NT SERVICE\\TrustedInstaller', entries: programs },
  'C:\\Program Files': { owner: 'NT SERVICE\\TrustedInstaller', entries: programs },
  'C:\\Windows\\notepad.exe': {
    owner: 'NT SERVICE\\TrustedInstaller',
    entries: ['NT SERVICE\\TrustedInstaller:(F)', 'BUILTIN\\Administrators:(RX)', 'NT AUTHORITY\\SYSTEM:(RX)', 'BUILTIN\\Users:(RX)',
      'APPLICATION PACKAGE AUTHORITY\\ALL APPLICATION PACKAGES:(RX)', 'APPLICATION PACKAGE AUTHORITY\\ALL RESTRICTED APPLICATION PACKAGES:(RX)'],
  },
  'C:\\Users': {
    owner: 'NT AUTHORITY\\SYSTEM',
    entries: ['NT AUTHORITY\\SYSTEM:(OI)(CI)(F)', 'BUILTIN\\Administrators:(OI)(CI)(F)', 'BUILTIN\\Users:(RX)', 'BUILTIN\\Users:(OI)(CI)(IO)(GR,GE)',
      'Everyone:(RX)', 'Everyone:(OI)(CI)(IO)(GR,GE)'],
  },
  'C:\\Users\\Public': {
    owner: 'NT AUTHORITY\\SYSTEM',
    entries: ['BUILTIN\\Administrators:(OI)(CI)(F)', 'CREATOR OWNER:(OI)(CI)(IO)(F)', 'NT AUTHORITY\\SYSTEM:(OI)(CI)(F)',
      ...['INTERACTIVE', 'SERVICE', 'BATCH'].flatMap((who) => [`NT AUTHORITY\\${who}:(OI)(CI)(IO)(M,DC)`, `NT AUTHORITY\\${who}:(RX,WD,AD)`])],
  },
  'C:\\Users\\Administrator': {
    owner: 'NT AUTHORITY\\SYSTEM',
    entries: ['NT AUTHORITY\\SYSTEM:(OI)(CI)(F)', 'BUILTIN\\Administrators:(OI)(CI)(F)', 'CORP\\Administrator:(OI)(CI)(F)'],
  },
}

export const systemPath = (path: string) => {
  const clean = path.replace(/\//g, '\\').replace(/(?<!:)\\+$/, '').toLowerCase()
  return Object.keys(systemPaths).find((p) => p.toLowerCase() === clean)
}
