# Ojos del modo piloto: lee la ventana activa con UI Automation. Solo lee; los clics y las teclas los envia Jarvis.
# Recibe ordenes por la entrada ("mira", "punto N", "foco", "en X Y", "ventana T") y responde una linea JSON por orden.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false; [Console]::InputEncoding = New-Object Text.UTF8Encoding $false
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class W {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out R r, int n);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(P f, IntPtr l);
  public static int[] Rect(IntPtr h) { R r; if (DwmGetWindowAttribute(h, 9, out r, 16) != 0) GetWindowRect(h, out r); return new[] { r.l, r.t, r.r - r.l, r.b - r.t }; }
  public static System.Collections.Generic.List<IntPtr> Tops() {
    var o = new System.Collections.Generic.List<IntPtr>();
    EnumWindows((h, l) => { int c = 0; var b = new StringBuilder(8); if (IsWindowVisible(h) && GetWindowText(h, b, 8) > 0 && (GetWindowLong(h, -20) & 0x80) == 0 && (DwmGetWindowAttribute(h, 14, out c, 4) != 0 || c == 0)) o.Add(h); return true; }, IntPtr.Zero);
    return o;
  }
  // Windows solo cede el primer plano si hubo una tecla reciente: por eso el Alt.
  public static void Front(IntPtr h) { if (IsIconic(h)) ShowWindow(h, 9); uint q, me = GetCurrentThreadId(), t = GetWindowThreadProcessId(GetForegroundWindow(), out q); bool on = t != 0 && t != me && AttachThreadInput(me, t, true); try { keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero); BringWindowToTop(h); SetForegroundWindow(h); } finally { if (on) AttachThreadInput(me, t, false); } }
}
'@
[void][W]::SetProcessDpiAwarenessContext([IntPtr](-4))
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [Windows.Automation.AutomationElement]; $V = [Windows.Automation.ValuePattern]
$req = New-Object Windows.Automation.CacheRequest
foreach ($p in $A::NameProperty, $A::ControlTypeProperty, $A::IsEnabledProperty, $A::IsOffscreenProperty, $A::IsPasswordProperty, $A::HasKeyboardFocusProperty, $A::BoundingRectangleProperty) { $req.Add($p) }
$req.Add($V::Pattern); $req.Add($V::ValueProperty)
$use = 'Button', 'CheckBox', 'ComboBox', 'Edit', 'Hyperlink', 'ListItem', 'MenuItem', 'RadioButton', 'TabItem', 'TreeItem', 'SplitButton', 'Document', 'DataItem', 'Slider'
$els = @(); $hwnd = [IntPtr]::Zero

function Get-Short($s, $n) { $s = ([string]$s -replace '\s+', ' ').Trim(); if ($s.Length -gt $n) { $s.Substring(0, $n) } else { $s } }
function Get-Front {
  $h = [W]::GetForegroundWindow(); $id = [uint32]0; [void][W]::GetWindowThreadProcessId($h, [ref]$id)
  $b = New-Object Text.StringBuilder 300; [void][W]::GetWindowText($h, $b, 300)
  @{ h = $h; pid = $id; proc = (Get-Process -Id $id -ErrorAction SilentlyContinue).ProcessName; title = Get-Short $b 120 }
}
function Get-Value($e) { if ($e.Cached.IsPassword) { return '' }; $o = $null; if ($e.TryGetCachedPattern($V::Pattern, [ref]$o)) { Get-Short $o.Cached.Value 160 } else { '' } }
function Get-Kind($e) { $e.Cached.ControlType.ProgrammaticName -replace 'ControlType\.', '' }

function Invoke-Mira {
  $f = Get-Front; $script:hwnd = $f.h; $script:els = @(); $items = @(); $texts = @(); $seen = @{}
  if ($f.h -ne [IntPtr]::Zero) {
    $c = $req.Activate(); try { $all = $A::FromHandle($f.h).FindAll('Descendants', [Windows.Automation.Automation]::ControlViewCondition) } finally { $c.Dispose() }
    foreach ($e in $all) {
      if ($e.Cached.IsOffscreen) { continue }
      $r = $e.Cached.BoundingRectangle; if ($r.IsEmpty -or $r.Width -lt 3 -or $r.Height -lt 3) { continue }
      $k = Get-Kind $e; $n = Get-Short $e.Cached.Name 90
      if ($k -eq 'Text') { $n = Get-Short $e.Cached.Name 400; if ($n -and $texts.Count -lt 140 -and -not $seen[$n]) { $seen[$n] = 1; $texts += $n }; continue }
      if ($use -notcontains $k -or $items.Count -ge 140) { continue }
      if (-not $n -and $k -notin 'Edit', 'Document') { continue }
      $items += @{ n = $items.Count + 1; k = $k; name = $n; val = Get-Value $e; on = $e.Cached.IsEnabled; foco = $e.Cached.HasKeyboardFocus; clave = $e.Cached.IsPassword }
      $script:els += $e
    }
  }
  @{ proc = $f.proc; pid = $f.pid; title = $f.title; hwnd = [string]$f.h; items = @($items); texts = @($texts); rect = [W]::Rect($f.h); otras = @(Get-Tops | Where-Object { $_.h -ne $f.h } | Select-Object -First 12 | ForEach-Object { $_.title }) }
}
function Get-Tops { foreach ($h in [W]::Tops()) { $b = New-Object Text.StringBuilder 300; [void][W]::GetWindowText($h, $b, 300); @{ h = $h; title = Get-Short $b 120 } } }
function Invoke-Ventana($t) {
  $l = @(Get-Tops); $w = @($l | Where-Object { $_.title -eq $t }) + @($l | Where-Object { $_.title.IndexOf($t, [StringComparison]::OrdinalIgnoreCase) -ge 0 }) | Select-Object -First 1
  if (-not $w) { return @{ no = 'no existe' } }
  [W]::Front($w.h)
  for ($i = 0; $i -lt 12 -and [W]::GetForegroundWindow() -ne $w.h; $i++) { Start-Sleep -Milliseconds 100; if ($i -eq 4) { try { [System.Windows.Automation.AutomationElement]::FromHandle($w.h).SetFocus() } catch { } } } # segundo intento si Windows no la trae al frente
  @{ title = $w.title; ok = ([W]::GetForegroundWindow() -eq $w.h) }
}
# Lo que hay en un punto de la pantalla, para juzgar un clic hecho por vista.
function Invoke-En([int]$x, [int]$y) {
  $f = Get-Front; $o = @{ proc = $f.proc; pid = $f.pid; title = $f.title; hwnd = [string]$f.h; k = ''; name = ''; clave = $false; otro = $false }
  try { $c = $A::FromPoint((New-Object Windows.Point $x, $y)).Current; $o.k = $c.ControlType.ProgrammaticName -replace 'ControlType\.', ''; $o.name = Get-Short $c.Name 90; $o.clave = $c.IsPassword; $o.otro = ($c.ProcessId -ne $f.pid) } catch { }
  $o
}
# Centro actual del control N, solo si la ventana y el control siguen ahi y nada lo tapa.
function Invoke-Punto([int]$n) {
  $f = Get-Front; if ($f.h -ne $hwnd -or $n -lt 1 -or $n -gt $els.Count) { return @{ no = 'cambio' } }
  $e = $els[$n - 1]
  try { $c = $e.Current; if ($c.IsOffscreen -or -not $c.IsEnabled -or (Get-Short $c.Name 90) -cne (Get-Short $e.Cached.Name 90)) { return @{ no = 'cambio' } }; $r = $c.BoundingRectangle } catch { return @{ no = 'cambio' } }
  $x = $r.X + $r.Width / 2; $y = $r.Y + $r.Height / 2; $pt = New-Object Windows.Point $x, $y
  try { if ($A::FromPoint($pt).Current.ProcessId -ne $c.ProcessId) { return @{ no = 'tapado' } } } catch { return @{ no = 'tapado' } }
  @{ x = [int]$x; y = [int]$y }
}
function Invoke-Foco {
  $f = Get-Front; $o = @{ proc = $f.proc; pid = $f.pid; title = $f.title; hwnd = [string]$f.h; k = ''; name = ''; clave = $true }
  try { $c = $A::FocusedElement.Current; $o.k = $c.ControlType.ProgrammaticName -replace 'ControlType\.', ''; $o.name = Get-Short $c.Name 90; $o.clave = $c.IsPassword } catch { }
  $o
}
[Console]::Out.WriteLine('{"listo":true}')
while ($null -ne ($l = [Console]::In.ReadLine())) {
  try { $o = switch -Regex ($l) { '^mira$' { Invoke-Mira } '^punto (\d+)$' { Invoke-Punto ([int]$Matches[1]) } '^foco$' { Invoke-Foco } '^en (-?\d+) (-?\d+)$' { Invoke-En ([int]$Matches[1]) ([int]$Matches[2]) } '^ventana (.+)$' { Invoke-Ventana $Matches[1] } default { @{ error = 'orden' } } } } catch { $o = @{ error = $_.Exception.Message } }
  [Console]::Out.WriteLine((ConvertTo-Json $o -Compress -Depth 4))
}
