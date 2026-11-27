param([int]$X, [int]$Y)
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class P {
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
}
"@
$pt = New-Object P+POINT
$pt.X = $X; $pt.Y = $Y
$h = [P]::WindowFromPoint($pt)
$sb = New-Object System.Text.StringBuilder 256
[void][P]::GetWindowText($h, $sb, 256)
Write-Output ("{0}|{1}" -f $h, $sb.ToString())