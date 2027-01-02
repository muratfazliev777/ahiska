package com.aura.tv;

/** Something that can be picked on a stage or in the dock. */
final class Entry {
    final String id, title, note, group;
    final Runnable open;
    /** What a long press does, or null. */
    final Runnable menu;
    final Pictures.Source art;
    /** Its picture comes over the network and may take a while. */
    boolean remote;

    Entry(String id, String title, String note, String group, Pictures.Source art, Runnable open, Runnable menu) {
        this.id = id;
        this.title = title;
        this.note = note;
        this.group = group;
        this.art = art;
        this.open = open;
        this.menu = menu;
    }
}
