import {lstatSync,realpathSync} from 'node:fs';
import path from 'node:path';

const fail=()=>{throw Object.assign(Error('The original test directory identity changed. Keep its files for review; no new target is accepted.'),{name:'TestStorageScopeError',code:'TEST_STORAGE_ROOT_CHANGED'});};
const folded=value=>process.platform==='win32'?value.toLowerCase():value;
export function validateDirectoryIdentity(value){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='birthtimeNs,device,inode'||Object.values(value).some(part=>typeof part!=='string'||!/^\d+$/.test(part)))fail();return Object.freeze({...value});}
export const directoryIdentity=info=>Object.freeze({device:String(info.dev),inode:String(info.ino),birthtimeNs:String(info.birthtimeNs)});
export function assertOriginalDirectoryProof(directory,expected){
 validateDirectoryIdentity(expected);if(typeof directory!=='string'||!path.isAbsolute(directory))fail();const target=path.resolve(directory),parsed=path.parse(target);let current=parsed.root;
 try{for(const part of target.slice(parsed.root.length).split(path.sep).filter(Boolean)){current=path.join(current,part);const info=lstatSync(current,{bigint:true});if(!info.isDirectory()||info.isSymbolicLink()||folded(path.resolve(realpathSync(current)))!==folded(current))fail();}const actual=directoryIdentity(lstatSync(target,{bigint:true}));if(Object.keys(actual).some(key=>actual[key]!==expected[key]))fail();}catch{fail();}return true;
}

// Optional, narrowly scoped original-directory proof for a freshly allocated
// test root. Ordinary production ACL callers keep their existing script.
// The handle excludes share-delete while the identity and path ACL are checked.
// This is not a promise of atomic confinement against hostile filesystem races.
export const ORIGINAL_DIRECTORY_ACL_SCRIPT=String.raw`$ErrorActionPreference='Stop'; $handle=$null; try {
 $inputValue=ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd()); $directory=[string]$inputValue.directory; $proof=$inputValue.expectedIdentity;
 Add-Type -AssemblyName System.Numerics;
 Add-Type -ReferencedAssemblies @('System.dll','System.Numerics.dll') -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Globalization;
using System.Numerics;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class ShipSimpleDirectoryProof {
 [StructLayout(LayoutKind.Sequential)] private struct Info {
  public uint Attributes,CreationLow,CreationHigh,AccessLow,AccessHigh,WriteLow,WriteHigh,VolumeSerial,SizeHigh,SizeLow,Links,IndexHigh,IndexLow;
 }
 [DllImport("kernel32.dll",EntryPoint="CreateFileW",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)] private static extern SafeFileHandle CreateFileW(string name,uint access,uint share,IntPtr security,uint disposition,uint flags,IntPtr template);
 [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] private static extern bool GetFileInformationByHandle(SafeFileHandle handle,out Info info);
 public static SafeFileHandle OpenAndCheck(string directory,string device,string inode,string birthtimeNs) {
  SafeFileHandle handle=CreateFileW(directory,0x80,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero);
  try { if(handle.IsInvalid)throw new Win32Exception(Marshal.GetLastWin32Error()); Check(handle,device,inode,birthtimeNs);return handle; }catch{handle.Dispose();throw;}
 }
 public static void Check(SafeFileHandle handle,string device,string inode,string birthtimeNs) {
  Info info;if(!GetFileInformationByHandle(handle,out info))throw new Win32Exception(Marshal.GetLastWin32Error());
  if((info.Attributes&0x400)!=0||(info.Attributes&0x10)==0)throw new InvalidOperationException("The original directory became a reparse point or file.");
  ulong id=((ulong)info.IndexHigh<<32)|info.IndexLow,ticks=((ulong)info.CreationHigh<<32)|info.CreationLow;
  BigInteger nanos=(new BigInteger(ticks)-new BigInteger(116444736000000000L))*100;
  if(info.VolumeSerial.ToString(CultureInfo.InvariantCulture)!=device||id.ToString(CultureInfo.InvariantCulture)!=inode||nanos.ToString(CultureInfo.InvariantCulture)!=birthtimeNs)throw new InvalidOperationException("The original directory identity changed.");
 }
}
'@;
 $handle=[ShipSimpleDirectoryProof]::OpenAndCheck($directory,[string]$proof.device,[string]$proof.inode,[string]$proof.birthtimeNs);
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User; $acl=New-Object Security.AccessControl.DirectorySecurity; $acl.SetOwner($sid); $acl.SetAccessRuleProtection($true,$false);
 $inherit=[Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'; $rule=New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl',$inherit,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow); $acl.AddAccessRule($rule);
 [ShipSimpleDirectoryProof]::Check($handle,[string]$proof.device,[string]$proof.inode,[string]$proof.birthtimeNs);
 [IO.Directory]::SetAccessControl($directory,$acl);
 [ShipSimpleDirectoryProof]::Check($handle,[string]$proof.device,[string]$proof.inode,[string]$proof.birthtimeNs);
} catch { [Console]::Error.Write('The original test directory identity or private permissions could not be confirmed.'); exit 1 } finally { if($handle){$handle.Dispose()} }`;
