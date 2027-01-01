import type { ArtOut, ArtTheme, Edge } from './types'
import { fillOf, rng, f1, svg, rect, circ, strips, tile, scatter, drift, vid, rowsOf, raised } from './kit'
const CITY = [
  '<rect x="22.4" y="616.3" width="6.2" height="7.2" fill="#451f66"/><rect x="4.4" y="629.3" width="6.2" height="7.2" fill="#451f66"/><rect x="50.4" y="683.7" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="193" y="593.8" width="5" height="6" fill="#ffb066" opacity="0.64"/><rect x="157" y="593.8" width="5" height="6" fill="#ffd27a" opacity="0.82"/><rect x="184" y="619.8" width="5" height="6" fill="#ffb066" opacity="0.57"/><rect x="184" y="606.8" width="5" height="6" fill="#ffd27a" opacity="0.80"/><rect x="156.4" y="580.2" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="230" y="703.2" width="5" height="6" fill="#ffb066" opacity="0.56"/><rect x="341" y="695.8" width="5" height="6" fill="#7ef0ff" opacity="0.65"/><rect x="358.4" y="656.2" width="6.2" height="7.2" fill="#341552"/><rect x="525" y="700" width="5" height="6" fill="#7ef0ff" opacity="0.89"/><rect x="552" y="609" width="5" height="6" fill="#7ef0ff" opacity="0.66"/><rect x="653.4" y="650" width="6.2" height="7.2" fill="#451f66"/><rect x="765" y="510.5" width="5" height="6" fill="#ffb066" opacity="0.75"/><rect x="765" y="523.5" width="5" height="6" fill="#ffb066" opacity="0.70"/><rect x="747" y="497.5" width="5" height="6" fill="#ffb066" opacity="0.62"/><rect x="815" y="458.1" width="5" height="6" fill="#ffb066" opacity="0.72"/><rect x="824" y="640.1" width="5" height="6" fill="#ff8fc0" opacity="0.81"/><rect x="814.4" y="470.5" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="861" y="669.9" width="5" height="6" fill="#ffd27a" opacity="0.79"/><rect x="851.4" y="656.3" width="6.2" height="7.2" fill="#451f66"/><rect x="861" y="656.9" width="5" height="6" fill="#ffb066" opacity="0.88"/><rect x="860.4" y="565.3" width="6.2" height="7.2" fill="#451f66"/><rect x="869.4" y="669.3" width="6.2" height="7.2" fill="#451f66"/><rect x="897.4" y="665.3" width="6.2" height="7.2" fill="#341552"/><rect x="942.4" y="691.3" width="6.2" height="7.2" fill="#341552"/><rect x="1082" y="647.1" width="5" height="6" fill="#ffb066" opacity="0.64"/><rect x="1064" y="647.1" width="5" height="6" fill="#ffd27a" opacity="0.74"/><rect x="1055" y="673.1" width="5" height="6" fill="#ffd27a" opacity="0.51"/><rect x="1161" y="584.5" width="5" height="6" fill="#ff8fc0" opacity="0.69"/><rect x="1170" y="701.5" width="5" height="6" fill="#ffb066" opacity="0.56"/><rect x="1161" y="688.5" width="5" height="6" fill="#ff8fc0" opacity="0.86"/><rect x="1161" y="597.5" width="5" height="6" fill="#ffb066" opacity="0.51"/><rect x="1285" y="675.6" width="5" height="6" fill="#ffb066" opacity="0.74"/><rect x="1294" y="662.6" width="5" height="6" fill="#ff8fc0" opacity="0.52"/><rect x="1385.4" y="685.3" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1418.4" y="585.5" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1437" y="612.1" width="5" height="6" fill="#ffb066" opacity="0.57"/><rect x="1568.4" y="675.7" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1578" y="663.3" width="5" height="6" fill="#ffb066" opacity="0.52"/><rect x="1578" y="611.3" width="5" height="6" fill="#7ef0ff" opacity="0.57"/><rect x="1614.4" y="674" width="6.2" height="7.2" fill="#341552"/><rect x="1623.4" y="674" width="6.2" height="7.2" fill="#341552"/>',
  '<rect x="22.4" y="694.3" width="6.2" height="7.2" fill="#451f66"/><rect x="78" y="684.3" width="5" height="6" fill="#ff8fc0" opacity="0.61"/><rect x="96.4" y="667.2" width="6.2" height="7.2" fill="#341552"/><rect x="106" y="602.8" width="5" height="6" fill="#ffb066" opacity="0.85"/><rect x="115" y="576.8" width="5" height="6" fill="#ffb066" opacity="0.58"/><rect x="96.4" y="550.2" width="6.2" height="7.2" fill="#341552"/><rect x="133" y="589.8" width="5" height="6" fill="#7ef0ff" opacity="0.53"/><rect x="175" y="567.8" width="5" height="6" fill="#ffd27a" opacity="0.80"/><rect x="166" y="684.8" width="5" height="6" fill="#7ef0ff" opacity="0.71"/><rect x="220.4" y="689.6" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="255" y="663.2" width="5" height="6" fill="#ffb066" opacity="0.74"/><rect x="254.4" y="649.6" width="6.2" height="7.2" fill="#451f66"/><rect x="303" y="533.9" width="5" height="6" fill="#ffb066" opacity="0.86"/><rect x="414" y="700.7" width="5" height="6" fill="#ffb066" opacity="0.68"/><rect x="465" y="696.8" width="5" height="6" fill="#ffb066" opacity="0.73"/><rect x="551.4" y="621.4" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="561" y="674" width="5" height="6" fill="#ffb066" opacity="0.86"/><rect x="598" y="624.5" width="5" height="6" fill="#ff8fc0" opacity="0.66"/><rect x="626.4" y="689" width="6.2" height="7.2" fill="#451f66"/><rect x="705" y="668.4" width="5" height="6" fill="#ff8fc0" opacity="0.62"/><rect x="696" y="668.4" width="5" height="6" fill="#ffd27a" opacity="0.74"/><rect x="755.4" y="665.9" width="6.2" height="7.2" fill="#341552"/><rect x="773.4" y="587.9" width="6.2" height="7.2" fill="#341552"/><rect x="815" y="666.1" width="5" height="6" fill="#7ef0ff" opacity="0.69"/><rect x="806" y="588.1" width="5" height="6" fill="#ffb066" opacity="0.69"/><rect x="889" y="691.9" width="5" height="6" fill="#ff8fc0" opacity="0.82"/><rect x="925" y="665.9" width="5" height="6" fill="#ffd27a" opacity="0.72"/><rect x="1017" y="690.8" width="5" height="6" fill="#ffb066" opacity="0.62"/><rect x="999" y="690.8" width="5" height="6" fill="#7ef0ff" opacity="0.53"/><rect x="999" y="703.8" width="5" height="6" fill="#7ef0ff" opacity="0.83"/><rect x="1073" y="543.1" width="5" height="6" fill="#ff8fc0" opacity="0.85"/><rect x="1100.4" y="668.7" width="6.2" height="7.2" fill="#451f66"/><rect x="1215" y="662.5" width="5" height="6" fill="#ffd27a" opacity="0.65"/><rect x="1161" y="636.5" width="5" height="6" fill="#7ef0ff" opacity="0.77"/><rect x="1215" y="532.5" width="5" height="6" fill="#ffd27a" opacity="0.81"/><rect x="1303" y="675.6" width="5" height="6" fill="#ffb066" opacity="0.58"/><rect x="1293.4" y="623" width="6.2" height="7.2" fill="#341552"/><rect x="1386" y="672.9" width="5" height="6" fill="#ff8fc0" opacity="0.54"/><rect x="1471" y="702.6" width="5" height="6" fill="#ffd27a" opacity="0.51"/><rect x="1453" y="611.6" width="5" height="6" fill="#ffb066" opacity="0.50"/><rect x="1577.4" y="506.7" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1569" y="598.3" width="5" height="6" fill="#ffd27a" opacity="0.51"/><rect x="1577.4" y="571.7" width="6.2" height="7.2" fill="#3c1a5e"/>',
  '<rect x="31.4" y="681.3" width="6.2" height="7.2" fill="#451f66"/><rect x="124" y="550.8" width="5" height="6" fill="#7ef0ff" opacity="0.88"/><rect x="133" y="641.8" width="5" height="6" fill="#ffd27a" opacity="0.64"/><rect x="133" y="615.8" width="5" height="6" fill="#ffd27a" opacity="0.73"/><rect x="174.4" y="554.2" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="166" y="554.8" width="5" height="6" fill="#7ef0ff" opacity="0.51"/><rect x="239" y="586.2" width="5" height="6" fill="#ffb066" opacity="0.63"/><rect x="229.4" y="650.6" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="273" y="637.2" width="5" height="6" fill="#ff8fc0" opacity="0.76"/><rect x="303" y="520.9" width="5" height="6" fill="#ffb066" opacity="0.52"/><rect x="302.4" y="598.3" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="350" y="539.8" width="5" height="6" fill="#ffb066" opacity="0.73"/><rect x="367.4" y="513.2" width="6.2" height="7.2" fill="#341552"/><rect x="349.4" y="591.2" width="6.2" height="7.2" fill="#341552"/><rect x="368" y="708.8" width="5" height="6" fill="#ffb066" opacity="0.57"/><rect x="368" y="695.8" width="5" height="6" fill="#ff8fc0" opacity="0.62"/><rect x="377" y="526.8" width="5" height="6" fill="#7ef0ff" opacity="0.61"/><rect x="432" y="700.7" width="5" height="6" fill="#7ef0ff" opacity="0.71"/><rect x="422.4" y="648.1" width="6.2" height="7.2" fill="#341552"/><rect x="474" y="709.8" width="5" height="6" fill="#ffb066" opacity="0.90"/><rect x="552" y="674" width="5" height="6" fill="#ff8fc0" opacity="0.85"/><rect x="607" y="624.5" width="5" height="6" fill="#ffd27a" opacity="0.71"/><rect x="765" y="536.5" width="5" height="6" fill="#ffb066" opacity="0.87"/><rect x="765" y="484.5" width="5" height="6" fill="#7ef0ff" opacity="0.70"/><rect x="815" y="497.1" width="5" height="6" fill="#ffd27a" opacity="0.78"/><rect x="796.4" y="444.5" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="860.4" y="617.3" width="6.2" height="7.2" fill="#451f66"/><rect x="843" y="669.9" width="5" height="6" fill="#ffb066" opacity="0.67"/><rect x="1017" y="703.8" width="5" height="6" fill="#ffd27a" opacity="0.72"/><rect x="981" y="651.8" width="5" height="6" fill="#ffd27a" opacity="0.89"/><rect x="1063.4" y="659.5" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1101" y="643.3" width="5" height="6" fill="#7ef0ff" opacity="0.87"/><rect x="1119" y="695.3" width="5" height="6" fill="#ff8fc0" opacity="0.65"/><rect x="1109.4" y="603.7" width="6.2" height="7.2" fill="#451f66"/><rect x="1100.4" y="681.7" width="6.2" height="7.2" fill="#451f66"/><rect x="1118.4" y="577.7" width="6.2" height="7.2" fill="#451f66"/><rect x="1196.4" y="661.9" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1188" y="636.5" width="5" height="6" fill="#ffd27a" opacity="0.61"/><rect x="1170" y="675.5" width="5" height="6" fill="#7ef0ff" opacity="0.63"/><rect x="1215" y="701.5" width="5" height="6" fill="#7ef0ff" opacity="0.68"/><rect x="1247.4" y="669.6" width="6.2" height="7.2" fill="#341552"/><rect x="1239" y="631.2" width="5" height="6" fill="#ffb066" opacity="0.69"/><rect x="1320.4" y="636" width="6.2" height="7.2" fill="#341552"/><rect x="1359" y="659.9" width="5" height="6" fill="#ffd27a" opacity="0.79"/><rect x="1428" y="573.1" width="5" height="6" fill="#ff8fc0" opacity="0.68"/><rect x="1437" y="651.1" width="5" height="6" fill="#ffd27a" opacity="0.53"/><rect x="1471" y="676.6" width="5" height="6" fill="#ffb066" opacity="0.68"/><rect x="1509.4" y="653.6" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1500.4" y="679.6" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1551" y="572.3" width="5" height="6" fill="#7ef0ff" opacity="0.85"/><rect x="1551" y="533.3" width="5" height="6" fill="#ffd27a" opacity="0.82"/><rect x="1550.4" y="519.7" width="6.2" height="7.2" fill="#3c1a5e"/>',
  '<rect x="14" y="707.9" width="5" height="6" fill="#ffb066" opacity="0.65"/><rect x="60" y="671.3" width="5" height="6" fill="#ffb066" opacity="0.80"/><rect x="96.4" y="654.2" width="6.2" height="7.2" fill="#341552"/><rect x="174.4" y="606.2" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="175" y="632.8" width="5" height="6" fill="#ffd27a" opacity="0.84"/><rect x="192.4" y="658.2" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="166" y="567.8" width="5" height="6" fill="#7ef0ff" opacity="0.70"/><rect x="221" y="638.2" width="5" height="6" fill="#ffb066" opacity="0.79"/><rect x="321" y="572.9" width="5" height="6" fill="#ffd27a" opacity="0.57"/><rect x="312" y="676.9" width="5" height="6" fill="#7ef0ff" opacity="0.56"/><rect x="303" y="663.9" width="5" height="6" fill="#ff8fc0" opacity="0.78"/><rect x="321" y="520.9" width="5" height="6" fill="#7ef0ff" opacity="0.62"/><rect x="377" y="565.8" width="5" height="6" fill="#7ef0ff" opacity="0.81"/><rect x="349.4" y="604.2" width="6.2" height="7.2" fill="#341552"/><rect x="441" y="700.7" width="5" height="6" fill="#7ef0ff" opacity="0.78"/><rect x="492" y="631.8" width="5" height="6" fill="#7ef0ff" opacity="0.75"/><rect x="552" y="596" width="5" height="6" fill="#ffb066" opacity="0.57"/><rect x="534" y="583" width="5" height="6" fill="#ffb066" opacity="0.72"/><rect x="561" y="557" width="5" height="6" fill="#ff8fc0" opacity="0.64"/><rect x="645" y="637.6" width="5" height="6" fill="#ffd27a" opacity="0.63"/><rect x="687" y="681.4" width="5" height="6" fill="#ff8fc0" opacity="0.88"/><rect x="774" y="601.5" width="5" height="6" fill="#ffb066" opacity="0.62"/><rect x="765" y="705.5" width="5" height="6" fill="#ffd27a" opacity="0.69"/><rect x="747" y="601.5" width="5" height="6" fill="#ffd27a" opacity="0.76"/><rect x="805.4" y="652.5" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="797" y="484.1" width="5" height="6" fill="#ff8fc0" opacity="0.69"/><rect x="797" y="653.1" width="5" height="6" fill="#ffd27a" opacity="0.61"/><rect x="796.4" y="496.5" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="861" y="695.9" width="5" height="6" fill="#ffb066" opacity="0.69"/><rect x="934" y="704.9" width="5" height="6" fill="#ffb066" opacity="0.57"/><rect x="934" y="691.9" width="5" height="6" fill="#ffb066" opacity="0.53"/><rect x="889" y="704.9" width="5" height="6" fill="#ffd27a" opacity="0.55"/><rect x="907" y="600.9" width="5" height="6" fill="#ffd27a" opacity="0.63"/><rect x="1081.4" y="594.5" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1055" y="634.1" width="5" height="6" fill="#ffd27a" opacity="0.84"/><rect x="1082" y="569.1" width="5" height="6" fill="#ffb066" opacity="0.82"/><rect x="1118.4" y="603.7" width="6.2" height="7.2" fill="#451f66"/><rect x="1206" y="571.5" width="5" height="6" fill="#7ef0ff" opacity="0.69"/><rect x="1170" y="649.5" width="5" height="6" fill="#ff8fc0" opacity="0.56"/><rect x="1196.4" y="609.9" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1196.4" y="596.9" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1238.4" y="643.6" width="6.2" height="7.2" fill="#341552"/><rect x="1311.4" y="662" width="6.2" height="7.2" fill="#341552"/><rect x="1385.4" y="659.3" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1519" y="706.2" width="5" height="6" fill="#ffd27a" opacity="0.81"/><rect x="1501" y="693.2" width="5" height="6" fill="#7ef0ff" opacity="0.55"/><rect x="1560" y="572.3" width="5" height="6" fill="#7ef0ff" opacity="0.65"/><rect x="1559.4" y="623.7" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1578" y="442.3" width="5" height="6" fill="#ffd27a" opacity="0.55"/>',
  '<rect x="133" y="680.8" width="5" height="6" fill="#ffb066" opacity="0.75"/><rect x="193" y="619.8" width="5" height="6" fill="#7ef0ff" opacity="0.81"/><rect x="312" y="546.9" width="5" height="6" fill="#ffb066" opacity="0.89"/><rect x="368" y="552.8" width="5" height="6" fill="#ffd27a" opacity="0.64"/><rect x="341" y="656.8" width="5" height="6" fill="#7ef0ff" opacity="0.63"/><rect x="358.4" y="539.2" width="6.2" height="7.2" fill="#341552"/><rect x="441" y="661.7" width="5" height="6" fill="#ffb066" opacity="0.58"/><rect x="492" y="657.8" width="5" height="6" fill="#ffd27a" opacity="0.71"/><rect x="552" y="648" width="5" height="6" fill="#ffd27a" opacity="0.74"/><rect x="525" y="583" width="5" height="6" fill="#7ef0ff" opacity="0.89"/><rect x="607" y="650.5" width="5" height="6" fill="#7ef0ff" opacity="0.88"/><rect x="589" y="650.5" width="5" height="6" fill="#ffb066" opacity="0.72"/><rect x="645" y="663.6" width="5" height="6" fill="#ff8fc0" opacity="0.88"/><rect x="627" y="702.6" width="5" height="6" fill="#ffd27a" opacity="0.64"/><rect x="705" y="694.4" width="5" height="6" fill="#ff8fc0" opacity="0.67"/><rect x="746.4" y="509.9" width="6.2" height="7.2" fill="#341552"/><rect x="756" y="640.5" width="5" height="6" fill="#ffb066" opacity="0.86"/><rect x="824" y="510.1" width="5" height="6" fill="#ff8fc0" opacity="0.77"/><rect x="824" y="497.1" width="5" height="6" fill="#ffd27a" opacity="0.78"/><rect x="924.4" y="639.3" width="6.2" height="7.2" fill="#341552"/><rect x="934" y="600.9" width="5" height="6" fill="#ffd27a" opacity="0.55"/><rect x="1008" y="703.8" width="5" height="6" fill="#ffb066" opacity="0.77"/><rect x="1064" y="543.1" width="5" height="6" fill="#ffb066" opacity="0.51"/><rect x="1205.4" y="596.9" width="6.2" height="7.2" fill="#3c1a5e"/><rect x="1248" y="709.2" width="5" height="6" fill="#ffb066" opacity="0.76"/><rect x="1247.4" y="643.6" width="6.2" height="7.2" fill="#341552"/><rect x="1428" y="703.1" width="5" height="6" fill="#ffb066" opacity="0.66"/><rect x="1437" y="690.1" width="5" height="6" fill="#ffb066" opacity="0.53"/><rect x="1453" y="650.6" width="5" height="6" fill="#7ef0ff" opacity="0.69"/><rect x="1462" y="702.6" width="5" height="6" fill="#ff8fc0" opacity="0.71"/><rect x="1578" y="689.3" width="5" height="6" fill="#ffd27a" opacity="0.86"/><rect x="1605.4" y="687" width="6.2" height="7.2" fill="#341552"/><rect x="1606" y="674.6" width="5" height="6" fill="#ffd27a" opacity="0.51"/>',
]
const seam = raised((_, q) => 5 * q.k - 1.5)

export const theme: ArtTheme = {
  seam,
  rise: (q) => (q.live ? 5 * q.k : 0),
  keep: true,
  css: `@keyframes nc-a{0%,100%{transform:translateX(-7px);opacity:.9}50%{transform:translateX(7px);opacity:.35}}@keyframes nc-b{0%,100%{transform:translateX(6px);opacity:.3}50%{transform:translateX(-7px);opacity:.95}}@keyframes nc-w{0%,38%{opacity:0}41%,84%{opacity:1}87%,100%{opacity:0}}`,
  draw(L) {
    const o: ArtOut = {},
      live = L.play === 'live',
      run = live ? 'running' : 'paused',
      lo = live ? 1 : 0.4,
      A = '#ff6fa8',
      B = '#ffc27a',
      C = '#7fe9ff',
      v = vid(L)
    const tube = (q: Edge) => {
      const id = 'nct' + q.i,
        y = q.y - 5 * q.k,
        d = `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f1(q.cx - q.m)}" x2="${f1(q.cx + q.m)}"><stop offset="0" stop-color="#ff6fa8" stop-opacity="0"/><stop offset=".2" stop-color="#ff6fa8"/><stop offset=".5" stop-color="#ffb066"/><stop offset=".8" stop-color="#7ef0ff"/><stop offset="1" stop-color="#7ef0ff" stop-opacity="0"/></linearGradient>`
      const dash = (t: number, yy: number, l: number, op: number) =>
        rect(q.cx + t * q.m - l * q.m * 0.5, yy, l * q.m, 1, `url(#${id})`, `rx=".5" opacity="${q.o(op)}"`)
      return [
        rect(q.cx - q.m, y - 1.2, q.m * 2, 4, `url(#${id})`, `rx="2" opacity="${q.o(0.22)}"`) +
          rect(q.cx - q.m, y, q.m * 2, 1.5, `url(#${id})`, `rx=".7" opacity="${q.o(0.95)}"`),
        dash(-0.36, y + 2.8, 0.5, 0.6) + dash(0.3, y + 2.8, 0.62, 0.6) + dash(0.02, y + 4.8, 0.4, 0.45),
        dash(0.02, y + 2.8, 0.34, 0.6) + dash(-0.22, y + 4.8, 0.3, 0.45) + dash(0.28, y + 4.8, 0.26, 0.45),
        d,
      ]
    }
    o.back = ''
    const cl = (() => {
      const R = rng(4)
      let s = ''
      for (let i = 0; i < 13; i++) {
        const x = R() * 620,
          y = 4 + R() * 36,
          l = 50 + R() * 150
        for (const d of [-620, 0, 620])
          s += `<path d="M${f1(x + d)} ${f1(y)}q${f1(l * 0.5)} ${f1(-2 - R() * 2)} ${f1(l)} 0q${f1(-l * 0.5)} ${f1(2.4)} ${f1(-l)} 0z" fill="${[A, B, '#ffd9a8'][i % 3]}" opacity="${f1(0.22 + (i % 4) * 0.13)}"/>`
      }
      return tile(620, 44, s)
    })()
    const star = tile(
      260,
      200,
      scatter(260, 200, 18, 7, (r) => circ(0, 0, 0.4 + r() * 0.6, '#fff', `opacity="${f1(0.25 + r() * 0.55)}"`)),
    )
    {
      o.title =
        `<i style="inset:0">${fillOf(star, 0, 0)}</i>` +
        drift(L.title, cl, { T: 70, op: 0.85, run }) +
        drift({ ...L.title, x: L.title.x + 210 }, cl, { T: 110, op: 0.45, run, dir: -1 })
    }
    // glints in a rectangle, two sets that swap
    const glint = (
      w: number,
      h: number,
      x0: number,
      x1: number,
      y0: number,
      y1: number,
      n: number,
      seed: number,
      ok?: (x: number, y: number, l: number) => boolean,
    ) => {
      const R = rng(seed),
        g = ['', '']
      for (let i = 0; i < n; i++) {
        const t = R(),
          y = y0 + (y1 - y0) * t,
          m = (x0 + x1) / 2,
          ww = ((x1 - x0) / 2) * (1 - 0.25 * t),
          u = (R() + R() + R()) / 1.5 - 1,
          x = m + u * ww,
          l = (5 + R() * 20) * (0.6 + t * 0.7)
        if (ok && !ok(x, y, l)) continue
        g[R() < 0.5 ? 0 : 1] += rect(
          x - l / 2,
          y,
          l,
          1 + R() * 1.1,
          [A, B, '#ffe9c8', C][(R() * R() * 4) | 0],
          `rx=".8" opacity="${f1(0.35 + R() * 0.6)}"`,
        )
      }
      return `<i style="inset:0;opacity:${lo}">${g.map((s, i) => `<i style="inset:0;animation:${i ? 'nc-b' : 'nc-a'} ${9 + i * 4}s ease-in-out ${-i * 3}s infinite ${run};will-change:transform,opacity">${svg(w, h, s)}</i>`).join('')}</i>`
    }
    if (L.side) o.rows = rowsOf(L, { line: A, wash: 'rgb(255 111 168/.16)', run, seam, live: tube })
    const CY = 436,
      CH = 280,
      cs = Math.max((L.W * 1.08) / 1600, L.H / 900)
    o.city = CITY.map(
      (g) =>
        `<b style="position:absolute;left:${f1((L.W - 1600 * cs) / 2)}px;top:${f1(L.H - (900 - CY) * cs)}px;width:${f1(1600 * cs)}px;height:${f1(CH * cs)}px;z-index:1;pointer-events:none;animation:amb-pan 80s ease-in-out infinite;will-change:transform,opacity"><svg width="100%" height="100%" viewBox="0 ${CY} 1600 ${CH}">${g}</svg></b>`,
    )
      .map((b, i) =>
        b.replace(
          'animation:amb-pan 80s ease-in-out infinite',
          'opacity:0;animation:amb-pan 80s ease-in-out infinite,nc-w ' +
            [34, 43, 52, 61, 70][i] +
            's linear ' +
            -i * 13 +
            's infinite ' +
            run,
        ),
      )
      .join('')
    if (L.status) {
      const { w, h, free, low } = L.status,
        x0 = v.x - L.status.x,
        x1 = x0 + v.w
      o.status = glint(
        w,
        h,
        x0,
        x1,
        1,
        h - 2,
        330,
        23,
        (x: number, y: number, l: number) => y < 8 || (y > low && x - l / 2 > free - 6) || y > h - 5,
      )
    }
    {
      const { w, h, v: q } = L.stage,
        S = strips(L)
      o.stage =
        (S.b > 4 ? glint(w, h, q.x, q.x + q.w, q.y + q.h + 1, h - 1, Math.round(60 + S.b * 5), 29) : '') +
        `<i style="left:${f1(q.x)}px;top:${f1(q.y + q.h - 30)}px;width:${f1(q.w)}px;height:30px;right:auto;bottom:auto;box-shadow:0 16px 40px 6px rgb(255 111 168/.4);opacity:${lo}"></i>`
    }
    return o
  },
}
