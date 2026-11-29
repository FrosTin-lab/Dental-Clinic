from PIL import Image, ImageDraw

S = 324
OUT = S // 4  # 81
GRAY = (152, 162, 179, 255)
TEAL = (15, 107, 92, 255)


def new_canvas():
    return Image.new("RGBA", (S, S), (0, 0, 0, 0))


def save(img, name):
    img.resize((OUT, OUT), Image.LANCZOS).save(f"miniprogram/assets/tabbar/{name}.png")


def home_icon(color):
    img = new_canvas()
    d = ImageDraw.Draw(img)
    w = 22
    d.polygon([(S // 2, 54), (36, 156), (S - 36, 156)], outline=color, width=w)
    d.line([(72, 150), (72, 270)], fill=color, width=w)
    d.line([(S - 72, 150), (S - 72, 270)], fill=color, width=w)
    d.line([(72, 270), (S - 72, 270)], fill=color, width=w)
    d.rectangle([(130, 196), (194, 270)], outline=color, width=w)
    save(img, "home" if color == GRAY else "home-active")


def message_icon(color):
    img = new_canvas()
    d = ImageDraw.Draw(img)
    w = 20
    d.rounded_rectangle([(44, 64), (S - 44, 218)], radius=42, outline=color, width=w)
    d.polygon([(104, 218), (104, 276), (162, 218)], fill=color)
    for x in (108, 162, 216):
        d.ellipse([(x - 9, 132 - 9), (x + 9, 132 + 9)], fill=color)
    save(img, "message" if color == GRAY else "message-active")


def profile_icon(color):
    img = new_canvas()
    d = ImageDraw.Draw(img)
    w = 20
    d.ellipse([(112, 48), (212, 148)], outline=color, width=w)
    d.arc([(50, 178), (274, 330)], start=200, end=340, fill=color, width=w)
    save(img, "profile" if color == GRAY else "profile-active")


home_icon(GRAY)
home_icon(TEAL)
message_icon(GRAY)
message_icon(TEAL)
profile_icon(GRAY)
profile_icon(TEAL)
print("tabbar icons generated")

