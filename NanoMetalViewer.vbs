Option Explicit
Dim fso, shell, baseDir, nodeExe, scriptPath, argPath, cmd

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

baseDir = fso.GetParentFolderName(WScript.ScriptFullName)
scriptPath = baseDir & "\open-file.mjs"

' Oncelik tasinabilir runtime\node.exe; yoksa sistemdeki node.exe kullanilir
If fso.FileExists(baseDir & "\runtime\node.exe") Then
  nodeExe = """" & baseDir & "\runtime\node.exe"""
Else
  nodeExe = "node.exe"
End If

If WScript.Arguments.Count > 0 Then
  argPath = " """ & WScript.Arguments(0) & """"
Else
  argPath = ""
End If

cmd = nodeExe & " """ & scriptPath & """" & argPath
shell.Run cmd, 0, False
