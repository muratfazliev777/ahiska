package com.aura.tv;

import java.util.List;

/** Long stages are divided into groups; Up leaps to the next one. */
final class Groups {
    private Groups() {}

    /** The start of the next group, and after the last the very beginning. */
    static int next(List<Entry> items, int from) {
        String group = items.get(from).group;
        for (int i = from + 1; i < items.size(); i++) if (!items.get(i).group.equals(group)) return i;
        return 0;
    }
}
