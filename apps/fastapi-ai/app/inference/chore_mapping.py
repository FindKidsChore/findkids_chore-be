# Stable task codes, independent of user-editable titles.
CHORE_CLASS_MAP = {
    "MAKE_BED": ("bed_made", "bed_unmade"),
    # "CLEAN_ROOM": ("tidy_room", "messy_room"),
    "FOLD_CLOTHES": ("folded_clothes", "unfolded_clothes"),
    "CLEAN_DESK": ("tidy_desk", "messy_desk"),
    # "FEED_PET": ("pet_bowl_full", "pet_bowl_empty"),
    "WASH_DISHES": ("washed_dishes", "unwashed_dishes"),
    "TAKE_OUT_TRASH": ("trash_taken_out", "trash_not_taken_out"),
}

# The checkpoint still has all 14 trained labels, including paused chore types.
MODEL_CLASS_LABELS = {label for pair in CHORE_CLASS_MAP.values() for label in pair} | {
    "tidy_room", "messy_room", "pet_bowl_full", "pet_bowl_empty",
}

# Only these chores have useful COCO context objects for the two-tier pilot.
COCO_CHORE_TYPES = frozenset(("MAKE_BED", "CLEAN_DESK", "WASH_DISHES"))
