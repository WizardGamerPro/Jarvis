'use strict';
// Pone música en la aplicación de Spotify: abre la búsqueda y pulsa el botón "Reproducir…" del resultado que mejor encaja.
// shortcut: depende de los nombres de los botones en español o inglés; si Spotify los cambia, queda abierta la búsqueda.
const { norm } = require('./intents');
const words = (t) => norm(t).replace(/[^a-z0-9ñ ]/g, ' ').split(/\s+/).filter(Boolean);
const OST = /^(?:soundtracks?|ost|sonora)$/;
const key = (t) => words(t).filter((w) => w.length > 2 && !/^(?:del?|las?|los|una?|con|para|por|the|and|for|musica|music)$/.test(w));
const PLAY = /^(Reproducir|Play|Pausar|Pause) (.+)$/;

/** Elige entre los botones de la página, en su orden (Spotify pone primero el mejor resultado). */
function choose(names, query) {
  const q = words(query), ost = q.some((x) => OST.test(x)), all = names.map((n) => n.match(PLAY)).filter(Boolean).map((m, i) => {
    const title = m[2].replace(/ (?:de|by) [^]*$/i, (x) => (words(x).every((w) => q.includes(w)) ? x : '')), w = words(title).length ? words(title) : words(m[2]);
    const inName = w.filter((x) => q.includes(x)).length / w.length, inQuery = q.filter((x) => w.includes(x)).length / Math.max(1, q.length);
    // "Thunder" gana a la lista "Imagine Dragons - Thunder": se pide título y luego artista. Si piden banda sonora, que lo sea.
    const bonus = ost ? (w.some((x) => OST.test(x)) ? 1 : 0) : !/ [-–—] /.test(title) && q.slice(0, w.length).join(' ') === w.join(' ') ? 1 : 0;
    return { button: m[0], title: m[2], playing: /^Paus/.test(m[1]), s: inName + inQuery - i * 0.01 + bonus };
  });
  const good = all.filter((x) => !key(query).length || key(query).some((w) => words(x.title).includes(w))); // sin coincidencias no se pone nada al azar
  const first = good.filter((x) => words(x.title).includes(key(query)[0])), best = first.length ? first : good;
  return best.length ? best.reduce((a, b) => (b.s > a.s ? b : a)) : null;
}

const UIA = `Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
function Get-Win { Get-Process Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1 }
$cond=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty,[Windows.Automation.ControlType]::Button)
function Get-Buttons { $w=Get-Win; if($w){ try { @([Windows.Automation.AutomationElement]::FromHandle($w.MainWindowHandle).FindAll('Descendants',$cond) | Where-Object { $_.Current.Name -cmatch '^(Reproducir|Play|Pausar|Pause) .' }) } catch { @() } } }
`;
// Espera a que la lista deje de moverse y tenga algo de lo pedido: entre búsquedas, Spotify pasa por la página Explorar.
const OPEN = UIA + `$old=(Get-Buttons | ForEach-Object { $_.Current.Name }) -join '|'
try { Start-Process $env:J_URI -ErrorAction Stop } catch { 'NO'; exit }
$t=[Diagnostics.Stopwatch]::StartNew(); $prev=''; $re='\\b('+$env:J_WORDS+')\\b'
while($t.Elapsed.TotalSeconds -lt 18){ Start-Sleep -Milliseconds 450; $now=@(Get-Buttons | ForEach-Object { $_.Current.Name }); $j=$now -join '|'
 $plain=($j.Normalize([Text.NormalizationForm]::FormD) -replace '\\p{Mn}','')
 if($now.Count -and $j -eq $prev -and $plain -match $re -and ($j -ne $old -or $t.Elapsed.TotalSeconds -gt 5)){ $now; exit }; $prev=$j }`;
const PRESS = UIA + `$b=Get-Buttons | Where-Object { $_.Current.Name.Trim() -ceq $env:J_NAME } | Select-Object -First 1
if($b){ $b.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
 $any=[Windows.Automation.AutomationElement]::FromHandle((Get-Win).MainWindowHandle)
 for($i=0;$i -lt 12;$i++){ Start-Sleep -Milliseconds 350; if(@($any.FindAll('Descendants',$cond) | Where-Object { $_.Current.Name -cmatch '^(Pausar|Pause)$' }).Count){ 'OK'; exit } } }`;

/** Devuelve { title } si empezó a sonar, { open: true } si solo quedó abierta la búsqueda, o null si Spotify no está instalado. */
async function play(ps, query) {
  const out = await ps(OPEN, { J_URI: 'spotify:search:' + encodeURIComponent(query), J_WORDS: key(query).map((w) => w.replace(/ñ/g, 'n')).join('|') || '\\w+' }, 30000);
  if (out.trim() === 'NO') return null;
  const b = choose(out.split(/\r?\n/).map((x) => x.trim()), query);
  if (!b) return { open: true };
  if (b.playing) return { title: b.title };
  return (await ps(PRESS, { J_NAME: b.button }, 15000)).trim() === 'OK' ? { title: b.title } : { open: true };
}
module.exports = { choose, play };
