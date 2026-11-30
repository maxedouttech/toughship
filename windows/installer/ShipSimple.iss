; ShipSimple Counter — Windows 11 Production Installer (Inno Setup 6)
; Build with: iscc /DAppVersion=2.50.0 windows\installer\ShipSimple.iss
; Sign the output installer with: scripts\release\sign-windows-release.ps1

#ifndef AppVersion
  #define AppVersion "2.51.0"
#endif

#define AppName "ShipSimple Counter"
#define AppPublisher "ShipSimple"
#define AppExeName "windows\ShipSimple.exe"

[Setup]
AppId={{8F54C6C1-6D93-4F29-9A61-3B58E2A7F250}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={localappdata}\Programs\ShipSimple
DefaultGroupName=ShipSimple
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
OutputDir=..\..\output\installer
OutputBaseFilename=ShipSimple-Setup-{#AppVersion}
UninstallDisplayName={#AppName}
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop icon for ShipSimple Counter"; GroupDescription: "Additional shortcuts:"
Name: "autostart"; Description: "Start ShipSimple Counter quietly in the &system tray when Windows starts"; GroupDescription: "Counter startup:"

[Files]
Source: "..\..\server.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\package.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\LICENSE"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\..\dist\*"; DestDir: "{app}\dist"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\lib\*"; DestDir: "{app}\lib"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\windows\*"; DestDir: "{app}\windows"; Excludes: "native-tray\*,installer\*"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\runtime\*"; DestDir: "{app}\runtime"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\browser-helper\*"; DestDir: "{app}\browser-helper"; Flags: ignoreversion recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "..\..\docs\Windows-Quick-Start.txt"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\..\docs\Counter-Features-{#AppVersion}.md"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist

[Icons]
Name: "{group}\ShipSimple Counter"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; Comment: "Open the ShipSimple shipping counter"
Name: "{group}\Uninstall ShipSimple Counter"; Filename: "{uninstallexe}"
Name: "{autodesktop}\ShipSimple Counter"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon; Comment: "Open the ShipSimple shipping counter"

[Registry]
; Optional quiet startup in Windows System Tray; removed automatically on uninstall
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "ShipSimple"; ValueData: """{app}\{#AppExeName}"" --no-browser"; Flags: uninsdeletevalue; Tasks: autostart

[Run]
Filename: "{app}\{#AppExeName}"; Description: "Launch ShipSimple Counter"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Preserve store records under {localappdata}\ShipSimple on uninstall so re-installing or upgrading never loses store data.
Type: dirifempty; Name: "{app}"
