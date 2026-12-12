; ToughShip Counter (toughship.io) — Windows 11 Production Installer (Inno Setup 6)
; Build with: iscc /DAppVersion=3.7.3 windows\installer\ToughShip.iss
; Sign the output installer with: scripts\release\sign-windows-release.ps1

#ifndef AppVersion
  #define AppVersion "3.7.3"
#endif

#ifndef PublicVersion
  #define PublicVersion "1.0.3"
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
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "{code:StartupValueName}"; ValueData: """{app}\{#AppExeName}"" --no-browser"; Flags: uninsdeletevalue; Tasks: autostart; Check: CanSetStartup

[Run]
Filename: "{app}\{#AppExeName}"; Description: "Launch ToughShip Counter"; Flags: nowait postinstall skipifsilent
Filename: "{app}\{#AppExeName}"; Flags: nowait postinstall; Check: ShouldLaunchAfterSilentInstall

[UninstallDelete]
; Preserve the existing local store on uninstall and upgrade.
Type: dirifempty; Name: "{app}"

[Code]
const
  StartupKey = 'Software\Microsoft\Windows\CurrentVersion\Run';

function IsOurStartupCommand(Command: String): Boolean;
begin
  Result := (CompareText(Command, ExpandConstant('"{app}\{#AppExeName}" --no-browser')) = 0) or
            (CompareText(Command, ExpandConstant('"{app}\windows\{#AppExeName}" --no-browser')) = 0) or
            (CompareText(Command, ExpandConstant('"{app}\windows\ShipSimple.exe" --no-browser')) = 0);
end;

function StartupValueName(Param: String): String;
var
  Command: String;
begin
  { Match the tray. Windows tracks startup approval by value name. }
  Result := 'ToughShip';
  if RegQueryStringValue(HKCU, StartupKey, 'ShipSimple', Command) then
    if IsOurStartupCommand(Command) then Result := 'ShipSimple';
end;

function CanSetStartup: Boolean;
var
  Name, Command: String;
begin
  Name := StartupValueName('');
  Result := not RegValueExists(HKCU, StartupKey, Name);
  if not Result then
    if RegQueryStringValue(HKCU, StartupKey, Name, Command) then
      Result := IsOurStartupCommand(Command);
end;

{ Retire only original files from the published Windows packages, after the
  new launcher is installed. Leave custom copies and the store profile alone. }
procedure RetireFile(const RelativePath, ExpectedHash: String);
var
  FileName: String;
begin
  FileName := ExpandConstant('{app}\') + RelativePath;
  try
    if FileExists(FileName) then
      if CompareText(GetSHA256OfFile(FileName), ExpectedHash) = 0 then
        DeleteFile(FileName);
  except
    Log('Kept an earlier launcher file that could not be verified.');
  end;
end;

procedure RetireTray;
var
  OldTray, NewTray, Hash, Shortcut, RunKey, Command: String;
  Shell, Link: Variant;
begin
  OldTray := ExpandConstant('{app}\windows\ShipSimple.exe');
  NewTray := ExpandConstant('{app}\{#AppExeName}');
  if not FileExists(OldTray) or not FileExists(NewTray) then Exit;
  try
    Hash := Lowercase(GetSHA256OfFile(OldTray));
    if (Hash <> '400fcdf0db5814bef0227a61996e5ee601280b61746c1bf8cf233ae15742b840') and
       (Hash <> '7eb8a358f122ccf8a03bc87e95fa3234da4e7650ac790dd6d6f2545fe1f867cc') and
       (Hash <> '51d2c8ec3e74f7e06df04d2e2d416c44a614912e23cdc8d0d7e567e6f876696a') then Exit;

    { Only redirect the shortcut created by Create Desktop Shortcut.cmd. }
    Shortcut := ExpandConstant('{userdesktop}\ToughShip.lnk');
    if FileExists(Shortcut) then
    begin
      Shell := CreateOleObject('WScript.Shell');
      Link := Shell.CreateShortcut(Shortcut);
      if CompareText(Link.TargetPath, OldTray) = 0 then
      begin
        if (Link.Arguments <> '') or
           (CompareText(Link.WorkingDirectory, ExpandConstant('{app}')) <> 0) then Exit;
        Link.TargetPath := NewTray;
        Link.Save;
      end;
    end;

    { Preserve an existing tray's quiet launch without opting anyone in. }
    RunKey := 'Software\Microsoft\Windows\CurrentVersion\Run';
    if RegQueryStringValue(HKCU, RunKey, 'ShipSimple', Command) then
    begin
      if CompareText(Command, '"' + OldTray + '" --no-browser') = 0 then
      begin
        if not RegWriteStringValue(HKCU, RunKey, 'ShipSimple', '"' + NewTray + '" --no-browser') then Exit;
      end
      else if Pos(Lowercase(OldTray), Lowercase(Command)) <> 0 then Exit;
    end;
    RetireFile('windows\ShipSimple.exe', Hash);
  except
    Log('Kept the earlier tray because Windows could not verify its shortcuts.');
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep <> ssPostInstall then Exit;
  RetireFile('Start ShipSimple.cmd', 'a76baa7f7df6873a72d5961938e4c32b8746ee42ccd60e1fe464ffaff4c672fc');
  RetireFile('windows\Start ShipSimple.cmd', 'ca480dd05ed469fa713bfeea1b8bfd838afa43ac70a85bf5a54d56ba1778f52f');
  RetireFile('windows\ShipSimple Preview.url', '424a5832c206bb647e949249ab36460f51d79d9c41dbb18f0dca732ed062d873');
  RetireTray;
end;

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

  { Safety net for older installs without --shutdown: stop any supported tray or node.exe inside the install folder. }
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
