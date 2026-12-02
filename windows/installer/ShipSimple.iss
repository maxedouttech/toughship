; ToughShip Counter (toughship.io) — Windows 11 Production Installer (Inno Setup 6)
; Build with: iscc /DAppVersion=3.7.0 windows\installer\ShipSimple.iss
; Sign the output installer with: scripts\release\sign-windows-release.ps1

#ifndef AppVersion
  #define AppVersion "3.7.0"
#endif

#define AppName "ToughShip Counter"
#define AppPublisher "ToughShip (toughship.io)"
#define AppExeName "windows\ShipSimple.exe"

[Setup]
AppId={{8F54C6C1-6D93-4F29-9A61-3B58E2A7F250}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL=https://www.toughship.io
AppSupportURL=https://github.com/maxedouttech/shipsimple-counter
AppUpdatesURL=https://github.com/maxedouttech/shipsimple-counter/releases
DefaultDirName={localappdata}\Programs\ToughShip
DefaultGroupName=ToughShip
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
OutputDir=..\..\output\installer
OutputBaseFilename=ToughShip-Setup-{#AppVersion}
UninstallDisplayName={#AppName}
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop icon for ToughShip Counter"; GroupDescription: "Additional shortcuts:"
Name: "autostart"; Description: "Start ToughShip Counter quietly in the &system tray when Windows starts"; GroupDescription: "Counter startup:"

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
Name: "{group}\ToughShip Counter"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; Comment: "Open ToughShip Counter — Built Like a Tank. Easy as a Tap."
Name: "{group}\Uninstall ToughShip Counter"; Filename: "{uninstallexe}"
Name: "{autodesktop}\ToughShip Counter"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon; Comment: "Open ToughShip Counter — Built Like a Tank. Easy as a Tap."

[Registry]
; Optional quiet startup in Windows System Tray; removed automatically on uninstall
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "ShipSimple"; ValueData: """{app}\{#AppExeName}"" --no-browser"; Flags: uninsdeletevalue; Tasks: autostart

[Run]
Filename: "{app}\{#AppExeName}"; Description: "Launch ToughShip Counter"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Preserve store records under {localappdata}\ShipSimple on uninstall so re-installing or upgrading never loses store data.
Type: dirifempty; Name: "{app}"
