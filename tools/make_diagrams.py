"""Генерация UML/DFD-диаграмм ИАС «ГЛАС» в SVG (tools/make_diagrams.py).
   Результат: docs/diagrams.html — 4 диаграммы, готовые к съёмке в PNG."""
import html, math

FS = 'font-family="Segoe UI,Arial,sans-serif"'
QA = {}

def esc(t): return html.escape(t, quote=True)

class SVG:
    def __init__(self, w, h, title):
        self.w, self.h, self.title = w, h, title
        self.parts = []
        self.shapes = []          # для проверки, что линия не идёт сквозь фигуру
        self.links = []
    def box(self, x, y, w, h, text, fill='#ffffff', stroke='#0b3a5b', fs=13, bold=False, rx=8, dash=None, align='middle'):
        td = f' stroke-dasharray="{dash}"' if dash else ''
        self.parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="1.4"{td}/>')
        lines = text.split('\n')
        lh = fs + 3.5
        startY = y + h / 2 - (len(lines) - 1) * lh / 2 + fs * 0.35
        for i, ln in enumerate(lines):
            self.parts.append(f'<text x="{x+w/2 if align=="middle" else x+10}" y="{startY+i*lh}" font-size="{fs}" '
                              f'{"font-weight=\'600\'" if bold and i==0 else ("font-weight=\'500\'" if bold else "")} fill="#0d1b26" text-anchor="{align}" {FS}>{esc(ln)}</text>')
        self.shapes.append({'kind': 'rect', 'x': x, 'y': y, 'w': w, 'h': h, 'text': text.split('\n')[0]})
        return (x, y, w, h)
    def actor(self, x, y, text, scale=1.0):
        s = scale
        self.parts.append(f'<g stroke="#0b3a5b" stroke-width="2" fill="none" stroke-linecap="round">'
                          f'<circle cx="{x}" cy="{y-26*s}" r="{9*s}"/>'
                          f'<line x1="{x}" y1="{y-17*s}" x2="{x}" y2="{y+8*s}"/>'
                          f'<line x1="{x-14*s}" y1="{y-8*s}" x2="{x+14*s}" y2="{y-8*s}"/>'
                          f'<line x1="{x}" y1="{y+8*s}" x2="{x-12*s}" y2="{y+26*s}"/>'
                          f'<line x1="{x}" y1="{y+8*s}" x2="{x+12*s}" y2="{y+26*s}"/></g>')
        for i, ln in enumerate(text.split('\n')):
            self.parts.append(f'<text x="{x}" y="{y+44*s+i*14}" font-size="12.5" font-weight="600" fill="#0b3a5b" text-anchor="middle" {FS}>{esc(ln)}</text>')
        return (x, y)
    def ellipse(self, cx, cy, rx, ry, text, fill='#f2f7fb', stroke='#0f5a80', fs=12):
        self.parts.append(f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{fill}" stroke="{stroke}" stroke-width="1.3"/>')
        lines = text.split('\n')
        for i, ln in enumerate(lines):
            self.parts.append(f'<text x="{cx}" y="{cy+4+(i-(len(lines)-1)/2)*13}" font-size="{fs}" fill="#0d1b26" text-anchor="middle" {FS}>{esc(ln)}</text>')
        self.shapes.append({'kind': 'ell', 'cx': cx, 'cy': cy, 'rx': rx, 'ry': ry, 'text': lines[0]})
        return (cx, cy, rx, ry)
    def note(self, x, y, text, fs=11, color='#4a5f70', anchor='start', italic=True, bold=False):
        for i, ln in enumerate(text.split('\n')):
            self.parts.append(f'<text x="{x}" y="{y+i*(fs+4)}" font-size="{fs}" fill="{color}" text-anchor="{anchor}" '
                              f'{"font-style=\'italic\'" if italic else ""} {"font-weight=\'700\'" if bold else ""} {FS}>{esc(ln)}</text>')
    def edge(self, x1, y1, x2, y2, label='', style='solid', color='#33566b', dash='6 4', label_dy=-6, arrow=True):
        self.link((x1, y1), (x2, y2), label=label, color=color,
                  dash=(dash if style == 'dash' else None), arrow=arrow, note_y=label_dy)
    def lline(self, pts, label='', color='#33566b', dash=None, arrow=True):
        """ломаная: строим как последовательность связок link(), чтобы каждая секция обходила фигуры"""
        for a, b in zip(pts, pts[1:]):
            lab = label if (label and (a, b) == (pts[len(pts)//2-1], pts[len(pts)//2])) else ''
            self.link(a, b, label=lab, color=color, dash=dash, arrow=arrow)

    # ---------- геометрия дляDiagram-ов ----------
    def _inside(self, sh, x, y, pad=0):
        if sh['kind'] == 'ell':
            return ((x-sh['cx'])/(sh['rx']+pad))**2 + ((y-sh['cy'])/(sh['ry']+pad))**2 <= 1
        if sh['kind'] == 'rect':
            return sh['x']-pad <= x <= sh['x']+sh['w']+pad and sh['y']-pad <= y <= sh['y']+sh['h']+pad
        return False

    def edge_point(self, e, toward, gap=7):
        """точка на границе эллипса e=(cx,cy,rx,ry) в направлении toward + отступ gap"""
        cx, cy, rx, ry = e
        dx, dy = toward[0]-cx, toward[1]-cy
        n = math.hypot(dx, dy) or 1
        t = 1.0 / math.hypot(dx/rx, dy/ry)
        return (cx + t*dx + (dx/n)*gap, cy + t*dy + (dy/n)*gap)

    def rect_edge_point(self, b, toward, gap=7):
        """точка на границе прямоугольника b=(x,y,w,h) в лучевом направлении к toward (без входа внутрь)"""
        bx, by, bw, bh = b
        cx, cy = bx+bw/2, by+bh/2
        tx, ty = toward
        s = 1e9
        for lam, dd in (((tx-cx)/max(bw/2, 1), (tx-cx)), ((ty-cy)/max(bh/2, 1), (ty-cy))):
            if abs(lam) > 1e-9:
                s = min(s, 1/abs(lam)) if abs(dd) > 1e-9 else s
        s = min(s, 1e9)
        x = tx if abs(tx-cx) <= bw/2 else (bx if tx < cx else bx+bw)
        y = ty if abs(ty-cy) <= bh/2 else (by if ty < cy else by+bh)
        if abs(tx-cx) > bw/2 and abs(ty-cy) > bh/2:
            x, y = (bx+bw/2), (by if ty < cy else by+bh)
        n = math.hypot(x-cx, y-cy) or 1
        return (x + (x-cx)/n*gap, y + (y-cy)/n*gap)

    def blockers(self, pts, skip=('ИАС',), step=6):
        """какие фигуры пересекает ломаная pts (кроме тех, чьи центры в skip)"""
        hits = set()
        for a, b in zip(pts, pts[1:]):
            n = max(2, int(math.hypot(b[0]-a[0], b[1]-a[1])/step))
            for i in range(n+1):
                x = a[0] + (b[0]-a[0])*i/n; y = a[1] + (b[1]-a[1])*i/n
                for sh in self.shapes:
                    if sh.get('thin'): continue
                    if sh['text'] in skip: continue
                    if self._inside(sh, x, y, -3):
                        hits.add(sh['text'])
        return hits

    def link(self, p1, p2, label='', color='#33566b', dash=None, width=1.2, arrow=False, skip=(), note_y=-6):
        """линия, которая обходит фигуры: сначала прямая, затем дуга, затем Г-образный обход"""
        if skip is None:
            skip = [x for x in (self.near_shape(p1), self.near_shape(p2)) if x]
        cands = [[p1, p2]]
        mx, my = (p1[0]+p2[0])/2, (p1[1]+p2[1])/2
        dx, dy = p2[0]-p1[0], p2[1]-p1[1]
        L = math.hypot(dx, dy) or 1
        px, py = -dy/L, dx/L
        for k in (26, 46, 70, 100, 140, -26, -46, -70, -100, -140):
            cands.append([p1, (mx+px*k, my+py*k), p2])
        for kx, ky in ((0, 1), (1, 0), (0, -1), (-1, 0)):
            cands.append([p1, (p1[0]+kx*60, p1[1]+ky*60), (p2[0]+kx*60, p2[1]+ky*60), p2])
        chosen = None; blocked = set()
        for pts in cands:
            b = self.blockers(pts, skip)
            if not b:
                chosen = pts; break
            if len(b) < len(blocked) or chosen is None:
                blocked = b; chosen = pts if chosen is None else chosen
        self.links.append({'pts': chosen, 'blocked': sorted(blocked), 'label': label})
        d = 'M ' + ' L '.join(f'{p[0]:.1f} {p[1]:.1f}' for p in chosen)
        if len(chosen) == 3:      # дуга — гладкая квадратичная кривая Безье
            d = f'M {chosen[0][0]:.1f} {chosen[0][1]:.1f} Q {chosen[1][0]:.1f} {chosen[1][1]:.1f} {chosen[2][0]:.1f} {chosen[2][1]:.1f}'
        else:                      # скруглённые углы у Г-обходов
            d = self.rounded_path(chosen, r=12)
        da = f' stroke-dasharray="{dash}"' if dash else ''
        mk = ' marker-end="url(#ar)"' if arrow else ''
        self.parts.append(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{width}"{da}{mk}/>')
        if label:
            # позиция подписи — середина длины ломаной (а не «второе» звено, как было раньше)
            seg = [math.hypot(b[0]-a[0], b[1]-a[1]) for a, b in zip(chosen, chosen[1:])]
            tot = sum(seg) or 1; want = tot/2; acc = 0; mid = chosen[0]
            for k, ln in enumerate(seg):
                if acc + ln >= want:
                    f = (want-acc)/ln if ln else 0
                    mid = (chosen[k][0]+(chosen[k+1][0]-chosen[k][0])*f,
                           chosen[k][1]+(chosen[k+1][1]-chosen[k][1])*f)
                    break
                acc += ln
            w = len(label) * 5.5 + 8
            self.parts.append(f'<rect class="thin" x="{mid[0]-w/2:.1f}" y="{mid[1]+note_y-9:.1f}" width="{w:.1f}" height="13" fill="#ffffff" opacity="0.92"/>')
            self.parts.append(f'<text x="{mid[0]:.1f}" y="{mid[1]+note_y:.1f}" font-size="10" fill="{color}" text-anchor="middle" {FS}>'
                              f'{esc(label)}</text>')
        return chosen

    def rounded_path(self, pts, r=12):
        d = f'M {pts[0][0]:.1f} {pts[0][1]:.1f}'
        for i in range(1, len(pts)-1):
            x0, y0 = pts[i-1]; x1, y1 = pts[i]; x2, y2 = pts[i+1]
            l0 = math.hypot(x1-x0, y1-y0) or 1; l1 = math.hypot(x2-x1, y2-y1) or 1
            rr = min(r, l0/2, l1/2)
            d += f' L {x1-(x1-x0)/l0*rr:.1f} {y1-(y1-y0)/l0*rr:.1f} Q {x1:.1f} {y1:.1f} {x1+(x2-x1)/l1*rr:.1f} {y1+(y2-y1)/l1*rr:.1f}'
        d += f' L {pts[-1][0]:.1f} {pts[-1][1]:.1f}'
        return d

    def qa(self):
        bad = [f"связь «{l['label'] or 'без подписи'}» пересекает: {', '.join(l['blocked'])}" for l in self.links if l['blocked']]
        return bad or ['пересечений нет: %d связей проложены чисто' % len(self.links)]


    def tag(self, x, y, text, color='#0b3a5b', size=11, anchor='middle'):
        self.parts.append(f'<text x="{x}" y="{y}" font-size="{size}" font-weight="600" fill="{color}" '
                          f'text-anchor="{anchor}" {FS}>{esc(text)}</text>')

    def render(self):
        return (f'<svg viewBox="0 0 {self.w} {self.h}" width="{self.w}" height={self.h} xmlns="http://www.w3.org/2000/svg">'
                f'<defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
                f'<path d="M0,0 L10,5 L0,10 z" fill="#33566b"/></marker></defs>'
                f'<rect width="{self.w}" height="{self.h}" fill="#ffffff"/>'
                + ''.join(self.parts) + '</svg>')

def right(b): return (b[0]+b[2], b[1]+b[3]/2)
def left(b): return (b[0], b[1]+b[3]/2)
def top(b): return (b[0]+b[2]/2, b[1])
def bottom(b): return (b[0]+b[2]/2, b[1]+b[3])

# ---------- 1. DFD ----------
d = SVG(1240, 720, 'DFD')
d.note(40, 34, 'Диаграмма потоков данных (DFD) ИАС «ГЛАС», уровень 0 → уровень 1', fs=17, color='#0b3a5b', italic=False, bold=True)
d.note(40, 58, 'Внешние сущности — прямоугольники, процессы — со скруглением, хранилище данных —справа выделено; пунктир — управляющий поток', fs=11)
ext1 = d.box(40, 120, 200, 66, 'ГРАЖДАНИН\n(заявитель)', fill='#eef4f9')
ext2 = d.box(40, 300, 200, 66, 'СПЕЦИАЛИСТ\nПОДРАЗДЕЛЕНИЯ', fill='#eef4f9')
ext3 = d.box(40, 470, 200, 66, 'КОНТРОЛИРУЮЩИЙ\nобщий отдел / глава', fill='#eef4f9')
ext4 = d.box(40, 620, 200, 60, 'АДМИНИСТРАТОР ИС', fill='#eef4f9')
ext5 = d.box(1000, 620, 200, 60, 'СЭД / Excel / архив\n(внешние системы)', fill='#f6f2fb', stroke='#5b3aa8')

p1 = d.box(400, 100, 300, 70, '1.0  ПРИЁМ И РЕГИСТРАЦИЯ\nформа, ассистент, номер mod-11', fill='#ffffff', fs=13)
p2 = d.box(400, 210, 300, 82, '2.0 АВТОМАТИЧЕСКАЯ ОБРАБОТКА\nтема → исполнитель → приоритет → срок\nдубли, тон, краткое содержание', fill='#eafaf4', stroke='#0f9d76')
p3 = d.box(400, 330, 300, 70, '3.0 РАБОТА С ОБРАЩЕНИЕМ\nстатусы, поручение, продление, отказ', fill='#ffffff')
p4 = d.box(400, 440, 300, 70, '4.0 КОНТРОЛЬ СРОКОВ\nSLA, эскалация 0–4, уведомления', fill='#fff6e8', stroke='#c47f17')
p5 = d.box(400, 550, 300, 70, '5.0 ДОКУМЕНТЫ И ОТЧЁТЫ\nответ .doc, реестр, XML/CSV, записка', fill='#ffffff')
db = d.box(830, 300, 220, 120, 'Д1. ОБРАЩЕНИЯ\n(IndexedDB glas_db)\nusers · appeals · logs\nsettings · seq', fill='#f7fafc', stroke='#0b3a5b')
# символ хранилища данных: двойная вертикальная черта у левого края
d.parts.append('<rect class="thin" x="836" y="306" width="4.5" height="108" fill="#0b3a5b"/>')
d.parts.append('<rect class="thin" x="844" y="306" width="4.5" height="108" fill="#0b3a5b"/>')

# --- потоки: прокладываются функцией link(), которая сама обходит фигуры ---
d.link(right(ext1), (330, 122), '', color='#33566b')
d.link((330, 122), left(p1), 'текст + реквизиты', color='#33566b', note_y=-10)
d.link(right(ext2), (352, 300), '', color='#33566b')
d.link((352, 300), (352, 365), '', color='#33566b')
d.link((352, 365), left(p3), 'решения специалиста', color='#33566b', note_y=-10)
d.link(right(ext3), (362, 503), '', color='#33566b')
d.link((362, 503), left(p4), 'контроль и отчёт', color='#33566b', note_y=-10)
d.link(right(ext4), (372, 650), '', color='#33566b')
d.link((372, 650), (372, 585), '', color='#33566b')
d.link((372, 585), left(p5), 'справочники, пороги', color='#33566b', note_y=-10)
d.link(bottom(p1), top(p2), 'карточка → автоматика', color='#0f9d76', note_y=-9)
d.link(bottom(p2), top(p3), 'тема · исполнитель · срок', color='#0f9d76', note_y=-9)
d.link(bottom(p3), top(p4), 'ход рассмотрения', color='#c47f17', note_y=-9)
d.link(bottom(p4), top(p5), 'просрочка, эскалация', color='#c47f17', note_y=-9)
d.link(right(p1), (790, 135), '', color='#33566b')
d.link((790, 135), (790, 268), 'создание записи', color='#33566b', note_y=-6)
d.link((790, 268), (790, 300), '', color='#33566b')
d.link((790, 300), (left(db)[0], 300), '', color='#33566b')
d.link(right(p2), (818, 251), '', color='#0f9d76')
d.link((818, 251), (818, 342), 'автозаполнение полей', color='#0f9d76', note_y=-6)
d.link((818, 342), (818, 352), '', color='#0f9d76')
d.link((818, 352), (left(db)[0], 352), '', color='#0f9d76')
d.link(right(p3), (760, 380), '', color='#33566b')
d.link((760, 380), left(db), 'чтение и запись', color='#33566b', note_y=-10)
d.link(right(p4), (742, 475), '', color='#c47f17')
d.link((742, 475), (742, 402), '', color='#c47f17')
d.link((742, 402), (left(db)[0], 402), 'журнал действий', color='#c47f17', note_y=-10)
d.link((right(db)[0], 340), (1112, 340), '', color='#5b3aa8')
d.link((1112, 340), (1112, 596), '', color='#5b3aa8')
d.link((1112, 596), top(ext5), 'выгрузка реестра (CSV/XLS/XML/JSON)', color='#5b3aa8', note_y=-12)
d.link(left(ext5), (700, 650), 'импорт CSV', color='#5b3aa8', note_y=-12)
d.link((700, 650), bottom(p5), '', color='#5b3aa8')
d.note(400, 690, 'Все процессы и хранилище выполняются на устройстве пользователя: сервер и интернет не требуются; '
                 'обмен с внешними системами — только файлами.', fs=11)
svg1 = d.render()
QA['dfd'] = d.qa()

# ---------- 2. Use case ----------
u = SVG(1280, 790, 'UC')
u.note(40, 34, 'Диаграмма вариантов использования (Use Case) ИАС «ГЛАС»', fs=17, color='#0b3a5b',
       italic=False, bold=True)
u.note(40, 58, 'Сплошная линия — ассоциация актёра с прецедентом (без стрелки, по UML); '
              'пунктир со стрелкой — связи include / extend.', fs=11)

frame = u.box(205, 96, 870, 604, '', fill='#fbfdfe', stroke='#0b3a5b', rx=14)
u.shapes[-1]['thin'] = True                       # рамка системы — не препятствие для линий
u.note(228, 122, 'ИАС «ГЛАС» — работа с обращениями граждан', fs=13.5, color='#0b3a5b', italic=False, bold=True)

RX, RY, LX, RXC, MX = 118, 34, 372, 908, 640
ROWS = [164, 254, 344, 434, 524, 614]
L_LABELS = ['Подать обращение', 'Проверить статус\nпо номеру', 'Получить уведомление',
            'Просмотреть\nреестр обращений', 'Взять в работу', 'Сформировать проект\nответа']
R_LABELS = ['Аналитика и\nпечатный отчёт', 'Продлить срок /\nотказать', 'Контроль просрочки\nи возврат в работу',
            'Импорт CSV /\nвыгрузка копии', 'Управление словарями\nи пользователями', 'Журнал действий\n(аудит)']

def E(name, cx, cy, rx, ry, text, fill='#f2f7fb', stroke='#0f5a80'):
    """эллипс-прецедент; возвращает кортеж (cx,cy,rx,ry,name)"""
    u.parts.append(f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{fill}" stroke="{stroke}" stroke-width="1.3"/>')
    lines = text.split('\n')
    u.shapes.append({'kind': 'ell', 'cx': cx, 'cy': cy, 'rx': rx, 'ry': ry, 'text': name})
    for i, ln in enumerate(lines):
        u.parts.append(f'<text x="{cx}" y="{cy+4+(i-(len(lines)-1)/2)*13.5}" font-size="12.5" fill="#0d1b26"'
                       f' text-anchor="middle" {FS}>{esc(ln)}</text>')
    return (cx, cy, rx, ry, name)

def A(x, y, text):
    u.parts.append(f'<g stroke="#0b3a5b" stroke-width="2.1" fill="none" stroke-linecap="round">'
                   f'<circle cx="{x}" cy="{y-44}" r="10"/>'
                   f'<line x1="{x}" y1="{y-34}" x2="{x}" y2="{y-2}"/>'
                   f'<line x1="{x-17}" y1="{y-24}" x2="{x+17}" y2="{y-24}"/>'
                   f'<line x1="{x}" y1="{y-2}" x2="{x-14}" y2="{y+18}"/>'
                   f'<line x1="{x}" y1="{y-2}" x2="{x+14}" y2="{y+18}"/></g>')
    for i, ln in enumerate(text.split('\n')):
        u.parts.append(f'<text x="{x}" y="{y+40+i*14}" font-size="12.5" font-weight="600" fill="#0b3a5b"'
                       f' text-anchor="middle" {FS}>{esc(ln)}</text>')
    return {'cx': x, 'cy': y - 12, 'side': -1 if x < 640 else 1}

def assoc(actor, ell, color='#355b70'):
    """связь актёр → прецедент: упирается в КРАЙ эллипса, не входя внутрь"""
    ax = actor['cx'] + actor['side'] * 22
    ay = actor['cy']
    cx, cy, rx, ry, nm = ell
    tx, ty = u.edge_point(ell[:4], (ax, ay), gap=9)
    pts = u.link((ax, ay), (tx, ty), color=color, skip=[nm, 'ИАС'], note_y=0)
    return pts

def dep(e1, e2, label, dir1=None, dir2=None):
    """пунктирная стрелка include/extend между эллипсами: концы на границах"""
    c1, c2 = (e1[0], e1[1]), (e2[0], e2[1])
    p1 = u.edge_point(e1[:4], c2 if dir1 is None else dir1, gap=8)
    p2 = u.edge_point(e2[:4], c1 if dir2 is None else dir2, gap=8)
    return u.link(p1, p2, label=label, color='#5b3aa8', dash='6 4', arrow=True, skip=[e1[4], e2[4]], note_y=-8)

L = [E(f'L{i+1}', LX, y, RX, RY, t) for i, (y, t) in enumerate(zip(ROWS, L_LABELS))]
R = [E(f'R{i+1}', RXC, y, RX, RY, t, fill='#f4f1fb', stroke='#5b3aa8') for i, (y, t) in enumerate(zip(ROWS, R_LABELS))]
M1 = E('M1', MX, 254, 118, 40, 'Пройти автообработку:\nтема · исполнитель · срок', fill='#eafaf4', stroke='#0f9d76')
M2 = E('M2', MX, 524, 118, 36, 'Поручение исполнителю', fill='#eafaf4', stroke='#0f9d76')

cit = A(110, 210, 'Гражданин\n(заявитель)')
spe = A(110, 560, 'Специалист\nподразделения')
con = A(1170, 210, 'Контролирующий\nобщий отдел')
adm = A(1170, 560, 'Администратор\nИС')

for e in (L[0], L[1], L[2]): assoc(cit, e)
for e in (L[3], L[4], L[5]): assoc(spe, e)
for e in (R[0], R[1], R[2]): assoc(con, e)
for e in (R[3], R[4], R[5]): assoc(adm, e)

dep(L[0], M1, '<<include>>')
dep(L[4], M2, '<<include>>')
dep(R[1], M1, '<<extend>>')
dep(M1, M2, '<<include>>')

u.note(205, 730, 'Актёр «Гражданин» работает без учётной записи; остальные — после входа (роли clerk / director / admin).', fs=11.5)
svg2 = u.render()
QA['usecase'] = u.qa()

# ---------- 3. ER ----------
e = SVG(1240, 700, 'ER')
e.note(40, 34, 'Диаграмма «сущность — связь» (ER) логической модели данных', fs=17, color='#0b3a5b', italic=False, bold=True)
def ent(x, y, name, rows, w=250):
    h = 34 + 19 * len(rows)
    e.parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" fill="#ffffff" stroke="#0b3a5b" stroke-width="1.5"/>')
    e.parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="30" rx="6" fill="#0b3a5b"/>')
    e.parts.append(f'<text x="{x+w/2}" y="{y+20}" font-size="14" font-weight="700" fill="#ffffff" text-anchor="middle" {FS}>{esc(name)}</text>')
    for i, r in enumerate(rows):
        col = '#0f5a80' if r.startswith('PK') or r.startswith('FK') else '#0d1b26'
        e.parts.append(f'<text x="{x+12}" y="{y+49+i*19}" font-size="12" fill="{col}" {FS}>{esc(r)}</text>')
    return (x, y, w, h)
us = ent(60, 120, 'users', ['PK id','login UNIQUE','name','role ENUM','FK dept_id','salt / hash','lastLogin, failed'])
ap = ent(430, 90, 'appeals', ['PK id','regNo UNIQUE (mod 11)','incomingDate, channel',' fullName, personType',' address, settlement, text',
        'FK topic_id, dept_id','categoryConfidence, keywords','priority, priorityScore','slaDays, deadline, status',
        'digest, tone, groupSize','startedDate, answerDate, closedDate','answerText, rejectReason'])
tp = ent(880, 100, 'topics', ['PK id','name','dept_id FK','keywords[] JSON','phrases[] JSON','weight'])
dp = ent(880, 320, 'departments', ['PK id','name, kind','head, phone, email','hours, note'])
lg = ent(430, 480, 'audit_log', ['PK id','ts, action, who','ref_id → appeals','details'])
nt = ent(60, 460, 'notes / timeline', ['PK id','FK appeal_id','ts, kind, text','who, auto'])
pl = ent(880, 480, 'sequences / settings', ['regPrefix, slaDays','dupThreshold','classifyThreshold','hashRounds, org'])
e.edge(us[2]+us[0], us[1]+40, ap[0], ap[1]+60, '1 : N\nподаёт')
e.edge(tp[0], tp[1]+60, ap[2]+ap[0], ap[1]+100, '1 : N\nотносится')
e.edge(dp[0], dp[1]+40, ap[2]+ap[0], ap[1]+160, '1 : N\nисполняет')
e.edge(lg[0]+80, lg[1], ap[0]+120, ap[1]+ap[2], 'N : 1\nфиксирует')
e.link((nt[0]+nt[2], nt[1]+34), (lg[0], lg[1]+74), label='', color='#8298a8', skip=['notes / timeline', 'audit_log'])
e.link((ap[0]+120, ap[1]+ap[2]), (nt[0]+nt[2], nt[1]+44), label='хроника 1 : N', color='#0b3a5b', skip=['appeals', 'notes / timeline'], note_y=-8)
e.link((pl[0], pl[1]+34), (lg[0]+lg[2], lg[1]+40), label='', color='#8298a8', skip=['sequences / settings', 'audit_log'])
e.note(60, 660, 'Индексы: appeals(deadline,status,dept_id,topic_id), appeals(regNo UNIQUE), audit_log(ts). '
              'В демо-версии сущности реализованы как коллекция JSON в IndexedDB; типы соответствуют SQL-эквиваленту.', fs=11)
svg3 = e.render()
QA['er'] = e.qa()

# ---------- 4. Layers ----------
l = SVG(1240, 520, 'ARCH')
l.note(40, 34, 'Программная архитектура: слои и модули ИАС «ГЛАС»', fs=17, color='#0b3a5b', italic=False, bold=True)
rows = [
    ('PRESENTATION', '#eaf2fb', ['index.html', 'views/*.js (8)', 'ui.js', 'charts.js (SVG)', 'css: base/layout/components/print']),
    ('APPLICATION', '#e6f7f1', ['app.js — hash-роутер, boot', 'auth.js — роли, сессия', 'enrich.js — оркестратор автоматики']),
    ('DOMAIN', '#fff6e8', ['classifier.js — NLP', 'sla.js — сроки 59-ФЗ', 'similar.js — дубли', 'respond.js — документы', 'sha256.js — хэш']),
    ('DATA ACCESS', '#f6f2fb', ['model.js — состояние, CRUD, аудит, экспорт', 'storage.js — IndexedDB + fallback localStorage']),
    ('REFERENCE', '#eef4f9', ['data/dictionaries.js — темы, отделы, праздники, шаблоны', 'data/seed.js — демо-набор']),
]
y = 80
for name, col, mods in rows:
    l.box(40, y, 160, 62, name, fill=col, fs=12.5, bold=True)
    x = 220
    for m in mods:
        w = 30 + len(m) * 6.5
        if x + w > 1200: break
        l.box(x, y, w, 62, m, fill='#ffffff', stroke='#8298a8', fs=11.5)
        x += w + 12
    y += 84
for i in range(len(rows) - 1):
    l.edge(120, 142 + i * 84, 120, 164 + i * 84, '')
l.note(40, y + 8, 'Внешних зависимостей (CDN, npm-пакетов) нет: приложение собирается из файлов и работает офлайн.', fs=11)
svg4 = l.render()
QA['arch'] = l.qa()

print('\n--- проверка пересечений (Use Case) ---')
for k, v in QA.items():
    [print(' ', k, '·', x) for x in v]
open('docs/diagrams.html', 'w', encoding='utf-8').write(
    '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Диаграммы ИАС ГЛАС</title>'
    '<style>body{margin:0;background:#fff;font-family:"Segoe UI",Arial,sans-serif}'
    'section{padding:18px;border-bottom:2px solid #d9e3ea}</style></head><body>'
    f'<section id="dfd">{svg1}</section><section id="uc">{svg2}</section>'
    f'<section id="er">{svg3}</section><section id="arch">{svg4}</section></body></html>')
print('docs/diagrams.html создан, 4 диаграммы')
