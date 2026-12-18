from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
out = root / "docs" / "media"
out.mkdir(parents=True, exist_ok=True)

font_path = Path("C:/Windows/Fonts/segoeuib.ttf")
font = ImageFont.truetype(str(font_path), 19)
small = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 13)

frames = []
chapters = [
    ("dashboard-light.png", "01 / Visão geral", "Indicadores por O.S., etapas e descritivo de horas"),
    ("kanban.png", "02 / Kanban por O.S.", "Backlog, Backlog Sprint, A fazer, Fazendo e tags de Sprint"),
    ("card-detail.png", "03 / Card estilo Jira", "Descrição rica, checklist, subtarefas, chat e botão Salvar"),
    ("calendar.png", "04 / Calendário", "Faixas contínuas de Sprints e prazos das entregas"),
    ("reports.png", "05 / Relatórios", "Exportação HTML mensal unificada e análises por sprint"),
    ("dashboard-dark.png", "06 / Tema escuro", "Mesma operação com tema escuro persistido"),
]

total_steps = len(chapters) * 8
for index, (name, title, subtitle) in enumerate(chapters):
    with Image.open(out / name) as im:
        scaled = im.convert("RGB").resize(
            (1000, round(im.height * 1000 / im.width)),
            Image.Resampling.LANCZOS,
        )
    max_scroll = min(max(0, scaled.height - 590), 220)
    for step in range(8):
        canvas = Image.new("RGB", (1040, 700), "#091b43")
        draw = ImageDraw.Draw(canvas)
        draw.text((22, 13), "SPRINTFY", font=font, fill="white")
        draw.text((22, 43), f"{title}  ·  {subtitle}", font=small, fill="#c7dcff")
        y = round(max_scroll * step / 7)
        crop = scaled.crop((0, y, 1000, min(y + 590, scaled.height)))
        canvas.paste(crop, (20, 79))
        draw.rectangle((20, 682, 1020, 686), fill="#263c66")
        draw.rectangle(
            (20, 682, round(20 + 1000 * ((index * 8 + step + 1) / total_steps)), 686),
            fill="#5edcff",
        )
        frames.append(canvas.quantize(colors=128))

frames[0].save(
    out / "product-tour.gif",
    save_all=True,
    append_images=frames[1:],
    duration=[1800 if i % 8 == 0 else 160 for i in range(len(frames))],
    loop=0,
    optimize=True,
)
print("Generated product-tour.gif and refreshed media sizes:")
for path in sorted(out.iterdir()):
    print(path.name, path.stat().st_size)
