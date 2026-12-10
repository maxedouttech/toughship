; ToughShip Counter (toughship.io) — Windows 11 Production Installer (Inno Setup 6)
; Build with: iscc /DAppVersion=3.7.1 windows\installer\ShipSimple.iss
; Sign the output installer with: scripts\release\sign-windows-release.ps1

#ifndef AppVersion
  #define AppVersion "3.7.1"
#endif

#ifndef PublicVersion
  #define PublicVersion "1.0.1"
#endif

#ifndef OutputName
  #define OutputName "ToughShip-Setup-v" + PublicVersion
#endif

#define AppName "ToughShip Counter"
#define AppPublisher "ToughShip (toughship.io)"
#define AppExeName "ToughShip.exe"

[Setup]
AppId={{8F54C6C1-6D93-4F29-9A61-3B58E2A7F250}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} v{#PublicVersion}
AppPublisher={#AppPublisher}
AppPublisherURL=https://toughship.io
AppSupportURL=https://github.com/maxedouttech/toughship
AppUpdatesURL=https://github.com/maxedouttech/toughship/releases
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
SetupIconFile=..\native-tray\toughship.ico
UninstallDisplayIcon={app}\{#AppExeName}
OutputDir=..\..\..\output\release-v{#PublicVersion}
OutputBaseFilename={#OutputName}
UninstallDisplayName={#AppName}
CloseApplications=yes
CloseApplicationsFilter=*.exe
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop icon for ToughShip Counter"; GroupDescription: "Additional shortcuts:"
Name: "autostart"; Description: "Start ToughShip Counter quietly in the &system tray when Windows starts"; GroupDescription: "Counter startup:"

[Files]
Source: "..\..\ToughShip.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\server.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\package.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\LICENSE"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\..\THIRD-PARTY-NOTICES.md"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\..\Start ToughShip.cmd"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\..\Start ShipSimple.cmd"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\..\dist\*"; DestDir: "{app}\dist"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\lib\*"; DestDir: "{app}\lib"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\windows\*"; DestDir: "{app}\windows"; Excludes: "native-tray\*,installer\*"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\runtime\*"; DestDir: "{app}\runtime"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\browser-helper\*"; DestDir: "{app}\browser-helper"; Flags: ignoreversion recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "..\..\docs\Windows-Quick-Start.txt"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\..\docs\USER-GUIDE.md"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\..\docs\SETUP-AND-API-KEYS.md"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\..\docs\zebra-printing.md"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist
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
Filename: "{app}\{#AppExeName}"; Flags: nowait postinstall; Check: ShouldLaunchAfterSilentInstall

[UninstallDelete]
; Preserve store records under {localappdata}\ShipSimple on uninstall so re-installing or upgrading never loses store data.
Type: dirifempty; Name: "{app}"

[Code]
function ShouldLaunchAfterSilentInstall: Boolean;
var
  I: Integer;
begin
  Result := False;
  if not WizardSilent then
    Exit;
  for I := 1 to ParamCount do
  begin
    if CompareText(ParamStr(I), '/LAUNCHAFTER') = 0 then
    begin
      Result := True;
      Exit;
    end;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ExePath: String;
  AppDir: String;
  PsCmd: String;
  ResultCode: Integer;
begin
  Result := '';
  AppDir := ExpandConstant('{app}');
  ExePath := AddBackslash(AppDir) + '{#AppExeName}';

  { First ask any running ToughShip tray host to exit cleanly (flushes store and terminates node.exe via Job Object). }
  if FileExists(ExePath) then
  begin
    Exec(ExePath, '--shutdown', AppDir, SW_HIDE, ewWaitUntilTerminated, ResultCode);
  end;

  { Safety net for older installs without --shutdown: stop any ToughShip/ShipSimple tray or node.exe inside the install folder. }
  AppDir := AddBackslash(AppDir);
  StringChangeEx(AppDir, '''', '''''', True);
  PsCmd := '-NoProfile -NonInteractive -WindowStyle Hidden -Command "' +
    '$dir = ''' + AppDir + '''; ' +
    'Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { ' +
    '  $_.ExecutablePath -and $_.ExecutablePath.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase) -and ' +
    '  ($_.Name -in @(''ToughShip.exe'',''ShipSimple.exe'',''node.exe'')) ' +
    '} | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"';
  Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), PsCmd, '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;
