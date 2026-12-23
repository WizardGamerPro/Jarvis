'use strict';
// Ciudad donde está el equipo, según el servicio de ubicación de Windows. Las coordenadas se redondean a ~1 km y no se guardan en disco.
const KEEP = 30 * 60000;
const ASK = `Add-Type -AssemblyName System.Device
$t=[Diagnostics.Stopwatch]::StartNew(); $w=New-Object System.Device.Location.GeoCoordinateWatcher; [void]$w.TryStart($false,[TimeSpan]::FromSeconds(5))
while($w.Position.Location.IsUnknown -and $w.Permission -ne 'Denied' -and $t.Elapsed.TotalSeconds -lt 10){ Start-Sleep -Milliseconds 150 }
$l=$w.Position.Location; if($l.IsUnknown){ "$($w.Permission)" } else { [string]::Format([Globalization.CultureInfo]::InvariantCulture,'{0:F2} {1:F2} {2:F0}',$l.Latitude,$l.Longitude,$l.HorizontalAccuracy) }`;
let last = null, busy = null;

async function locate(ps, get) {
  const m = (await ps(ASK, {}, 15000)).trim().match(/^(-?\d+\.\d+) (-?\d+\.\d+) (\d+|NaN)$/);
  if (!m) throw new Error('Windows no dio la ubicación');
  if (+m[3] > 25000) throw new Error('ubicación demasiado imprecisa'); // por la dirección IP puede señalar otra ciudad
  const j = await get(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${m[1]}&longitude=${m[2]}&localityLanguage=es`), name = j.city || j.locality;
  if (!name) throw new Error('lugar sin nombre');
  return { name, latitude: +m[1], longitude: +m[2] };
}
/** { name, latitude, longitude }, o null si no se pudo. Se recuerda media hora. */
async function here(ps, get, log) {
  if (last && Date.now() - last.at < KEEP) return last.p;
  busy = busy || locate(ps, get).then((p) => { last = { p, at: Date.now() }; return p; }).catch((e) => { log('ubicación: ' + e.message); return null; }).finally(() => { busy = null; });
  return busy;
}
module.exports = { here, locate };
