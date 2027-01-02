package com.aura.tv;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.Rect;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.view.animation.Interpolator;
import android.view.animation.PathInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.TextView;

/** A card that rises towards the viewer when focused. The glass around it is drawn by {@link Scene}. */
final class Tile extends FrameLayout {
    static final int WIDTH = 130;
    static final int HEIGHT = 74;
    static final int RADIUS = 13;
    private static final int LABEL = 24;
    private static final float FOCUS_SCALE = 1.07f;
    private static final Interpolator SETTLE = new PathInterpolator(0.16f, 1f, 0.3f, 1f);

    interface Host {
        void onFocused(Tile tile);

        /** Where a press of the remote should take the focus, or null to stay put. */
        Tile neighbour(Tile from, int direction);
    }

    final String title;
    /** Glass tiles have no background of their own. */
    boolean glass;
    private final FrameLayout card;
    private final ImageView image;
    private final TextView label;
    private final Host host;

    Tile(Context c, String title, boolean glass, Host host) {
        super(c);
        this.title = title;
        this.glass = glass;
        this.host = host;
        setFocusable(true);
        setClipChildren(false);
        setClipToPadding(false);
        setDefaultFocusHighlightEnabled(false);
        setContentDescription(title);

        card = new FrameLayout(c);
        card.setClipToOutline(true);
        card.setOutlineProvider(new ViewOutlineProvider() {
            @Override
            public void getOutline(View v, Outline o) {
                o.setRoundRect(0, 0, v.getWidth(), v.getHeight(), px(RADIUS));
            }
        });
        card.setPivotX(px(WIDTH) / 2f);
        card.setPivotY(px(HEIGHT) / 2f);
        card.setCameraDistance(px(1400));
        addView(card, new LayoutParams(px(WIDTH), px(HEIGHT)));

        image = new ImageView(c);
        card.addView(image, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));

        label = new TextView(c);
        label.setText(title);
        label.setTextColor(Color.WHITE);
        label.setTypeface(getResources().getFont(R.font.inter_regular));
        label.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 11.5f);
        label.setShadowLayer(px(3), 0, px(1), 0x66000000);
        label.setSingleLine(true);
        label.setEllipsize(TextUtils.TruncateAt.END);
        label.setGravity(Gravity.CENTER);
        label.setAlpha(0.78f);
        addView(label, new LayoutParams(px(WIDTH), px(LABEL), Gravity.BOTTOM));
    }

    /** Room for the card and, if it has one, the title below it. */
    int rowHeight() {
        return label.getVisibility() == GONE ? HEIGHT + 4 : HEIGHT + LABEL + 6;
    }

    /** Writes the title across the card itself, for channels that come without a logo. */
    void setTitleArt() {
        label.setVisibility(GONE);
        TextView big = new TextView(getContext());
        big.setText(title);
        big.setTextColor(Color.WHITE);
        big.setTypeface(getResources().getFont(R.font.inter_semibold));
        big.setTextSize(TypedValue.COMPLEX_UNIT_DIP, title.length() > 16 ? 13.5f : 16);
        big.setLetterSpacing(-0.015f);
        big.setLineSpacing(0, 1.05f);
        big.setShadowLayer(px(4), 0, px(1), 0x59000000);
        big.setGravity(Gravity.CENTER);
        big.setMaxLines(2);
        big.setPadding(px(10), 0, px(10), 0);
        // A long name shrinks to fit: it must never be split in the middle of a word.
        float widest = 0;
        for (String word : title.split(" ")) widest = Math.max(widest, big.getPaint().measureText(word));
        float room = px(WIDTH - 22);
        if (widest > room) big.setTextSize(TypedValue.COMPLEX_UNIT_PX, big.getTextSize() * room / widest);
        card.addView(big, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
    }

    void setArt(Bitmap art, boolean fill, int accent) {
        setArt(new BitmapDrawable(getResources(), art), fill, accent);
    }

    void setArt(Drawable art, boolean fill, int accent) {
        if (fill) {
            glass = false;
            card.setBackgroundColor(accent);
            image.setPadding(0, 0, 0, 0);
            image.setScaleType(ImageView.ScaleType.CENTER_CROP);
        } else {
            if (!glass) {
                card.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                        new int[]{Art.shade(accent, 1.28f), Art.shade(accent, 0.72f)}));
            }
            int p = px(glass ? 20 : 14);
            image.setPadding(p, p, p, p);
            image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        }
        image.setImageDrawable(art);
    }

    @Override
    protected void onFocusChanged(boolean gain, int direction, Rect previous) {
        super.onFocusChanged(gain, direction, previous);
        if (gain) {
            // Tip the card the way the focus is travelling and let it swing level again.
            if (direction == FOCUS_RIGHT || direction == FOCUS_LEFT) {
                card.setRotationY(direction == FOCUS_RIGHT ? 9 : -9);
            } else if (direction == FOCUS_DOWN || direction == FOCUS_UP) {
                card.setRotationX(direction == FOCUS_DOWN ? -9 : 9);
            }
        }
        float scale = gain ? FOCUS_SCALE : 1;
        card.animate().scaleX(scale).scaleY(scale).rotationX(0).rotationY(0)
                .setDuration(gain ? 520 : 380).setInterpolator(SETTLE);
        label.animate().alpha(gain ? 1 : 0.78f).translationY(gain ? px(7) : 0)
                .setDuration(gain ? 520 : 380).setInterpolator(SETTLE);
        if (gain) host.onFocused(this);
    }

    /** The card gives under the finger while OK is held down. */
    @Override
    public void setPressed(boolean pressed) {
        boolean changed = pressed != isPressed();
        super.setPressed(pressed);
        if (!changed || card == null) return;
        float scale = pressed ? 0.97f : isFocused() ? FOCUS_SCALE : 1;
        card.animate().scaleX(scale).scaleY(scale).setDuration(pressed ? 110 : 420).setInterpolator(SETTLE);
    }

    @Override
    public View focusSearch(int direction) {
        Tile next = host.neighbour(this, direction);
        return next == null ? this : next;
    }

    @Override
    public boolean onKeyUp(int key, KeyEvent e) {
        if (key == KeyEvent.KEYCODE_MENU) return performLongClick();
        return super.onKeyUp(key, e);
    }

    private int px(float dp) {
        return Math.round(dp * getResources().getDisplayMetrics().density);
    }
}
