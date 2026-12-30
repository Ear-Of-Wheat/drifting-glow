"""Slice the Act 1 sprite sheets at their original pixel scale.

Install Pillow, NumPy and SciPy with `python -m pip install Pillow numpy scipy`.
Run `python tools/slice_act1_assets.py` after placing the source art in public/assets.
"""

import argparse
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage


CHARACTERS = Path('characters/maisui')
ITEMS = Path('items')
SHEETS = {
    CHARACTERS / 'maisui_sheet.png': (
        ('idle', 'walk_1', 'walk_2', 'walk_3', 'walk_4'),
        ('inspect', 'sit', 'raise_lantern'),
    ),
    ITEMS / 'signpost_sheet.png': (('signpost_post', 'signpost_plaque'),),
    ITEMS / 'skylark_feathers_sheet.png': (('skylark_nest', 'feather_gold', 'feather_blue', 'feather_green'),),
}
SINGLE_IMAGES = (CHARACTERS / 'lantern.png', ITEMS / 'stele_closeup.png')
NEIGHBORS = np.ones((3, 3), dtype=bool)
PADDING = 4


def read_transparent(path):
    with Image.open(path) as source:
        image = source.convert('RGBA')
        pixels = np.array(image)
    if np.count_nonzero(pixels[..., 3] < 128) >= pixels.shape[0] * pixels.shape[1] * 0.01:
        return image, False

    rgb = pixels[..., :3].astype(np.float32)
    ink = 255 - rgb.min(axis=2)
    border = np.zeros(ink.shape, dtype=bool)
    border[[0, -1], :] = True
    border[:, [0, -1]] = True
    white_border = border & (ink <= 15)
    if white_border.sum() < border.sum() * 0.9:
        raise ValueError(f'{path.name}: no transparent or near-white backdrop detected')

    # Flood only from the sheet border so enclosed pale highlights stay opaque.
    background = ndimage.binary_propagation(white_border, mask=ink < 64)
    coverage = np.clip((ink[background] - 2) / 62, 0, 1)
    # Remove the white matte from partially covered pixels for compositing on dark scenes.
    safe_coverage = np.maximum(coverage, 1 / 255)
    foreground = 255 - (255 - rgb[background]) / safe_coverage[:, None]
    pixels[background, :3] = np.clip(np.rint(foreground), 0, 255).astype(np.uint8)
    pixels[background, 3] = np.rint(255 * coverage).astype(np.uint8)
    return Image.fromarray(pixels), True


def locate_components(image, count, name):
    alpha = np.asarray(image.getchannel('A'))
    # Alpha 1–2 from neighboring glows can touch and bridge otherwise separate sprites.
    labels, _ = ndimage.label(alpha >= 3, structure=NEIGHBORS)
    areas = np.bincount(labels.ravel())
    boxes = ndimage.find_objects(labels)
    minimum_area = max(12, round(alpha.size * 0.001))
    parts = [(index, box) for index, box in enumerate(boxes, 1) if areas[index] >= minimum_area]
    if len(parts) != count:
        raise ValueError(f'{name}: expected {count} sprites, found {len(parts)} distinct foreground regions')
    return labels, parts


def extract_sprite(image, labels, label, box):
    ys, xs = box
    left, top = max(0, xs.start - PADDING), max(0, ys.start - PADDING)
    right, bottom = min(image.width, xs.stop + PADDING), min(image.height, ys.stop + PADDING)
    sprite = image.crop((left, top, right, bottom))
    region = labels[top:bottom, left:right]
    support = ndimage.binary_dilation(region == label, structure=NEIGHBORS, iterations=2)
    # Retain the original alpha of the sprite and its faint fringe, with no pixels from another region.
    keep = support & ((region == label) | (region == 0))
    sprite.putalpha(Image.fromarray(np.where(keep, np.asarray(sprite.getchannel('A')), 0)))
    return sprite.crop(sprite.getchannel('A').getbbox())


def slice_sheet(image, rows, name):
    labels, parts = locate_components(image, sum(map(len, rows)), name)
    parts.sort(key=lambda part: (part[1][0].start + part[1][0].stop) / 2)
    outputs = {}
    previous_bottom = 0
    for row in rows:
        group, parts = parts[:len(row)], parts[len(row):]
        if min(box[0].start for _, box in group) < previous_bottom:
            raise ValueError(f'{name}: detected sprite rows overlap vertically')
        previous_bottom = max(box[0].stop for _, box in group)
        group.sort(key=lambda part: (part[1][1].start + part[1][1].stop) / 2)
        for filename, (label, box) in zip(row, group):
            outputs[filename] = extract_sprite(image, labels, label, box)
    return outputs


def foot_anchor(sprite):
    alpha = np.asarray(sprite.getchannel('A'))
    foot_y, foot_x = np.nonzero(alpha >= 48)
    baseline = int(foot_y.max()) + 1
    foot_band = foot_x[foot_y >= baseline - max(2, round(sprite.height * 0.09))]
    center = int((foot_band.min() + foot_band.max() + 1) // 2)
    return center, baseline


def align_character_frames(frames):
    anchors = {name: foot_anchor(sprite) for name, sprite in frames.items()}
    half_width = PADDING + max(max(x, frames[name].width - x) for name, (x, _) in anchors.items())
    top = PADDING + max(y for _, y in anchors.values())
    bottom = PADDING + max(frames[name].height - y for name, (_, y) in anchors.items())
    for name, sprite in frames.items():
        x, y = anchors[name]
        frame = Image.new('RGBA', (2 * half_width, top + bottom))
        frame.paste(sprite, (half_width - x, top - y))
        yield name, frame


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--asset-root', type=Path, default=Path(__file__).resolve().parents[1] / 'public/assets')
    root = parser.parse_args().asset_root
    outputs = {}
    for relative_path, rows in SHEETS.items():
        source = root / relative_path
        image, removed_matte = read_transparent(source)
        if removed_matte:
            outputs[source] = image
        sprites = slice_sheet(image, rows, relative_path.name)
        frames = align_character_frames(sprites) if relative_path.parent == CHARACTERS else sprites.items()
        for name, sprite in frames:
            outputs[source.with_name(f'{name}.png')] = sprite

    for relative_path in SINGLE_IMAGES:
        source = root / relative_path
        image, removed_matte = read_transparent(source)
        if removed_matte:
            outputs[source] = image

    for path, image in outputs.items():
        image.save(path)
        print(f'{path.relative_to(root).as_posix()}: {image.width} x {image.height}')


if __name__ == '__main__':
    main()
