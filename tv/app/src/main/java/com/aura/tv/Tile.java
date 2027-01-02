package com.aura.tv;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.view.animation.DecelerateInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.TextView;

/** A card that lifts and brightens when focused, with its name appearing underneath. */
final class Tile extends FrameLayout {
    static final int WIDTH = 130;
    static final int HEIGHT = 74;
    private static final int LABEL = 24;
    private static final int RADIUS = 11;
    private static final float FOCUS_SCALE = 1.13f;

    interface OnFocused {
        void onFocused(Tile tile);
    }

    final String title;
    int accent = 0xFF3A3F63;
    private final FrameLayout card;
    private final ImageView image;
    private final View shine;
    private final TextView label;
    private final OnFocused onFocused;

    Tile(Context c, String title, OnFocused onFocused) {
        super(c);
        this.title = title;
        this.onFocused = onFocused;
        setFocusable(true);
        setClipChildren(false);
        setDefaultFocusHighlightEnabled(false);
        setContentDescription(title);

        card = new FrameLayout(c);
        card.setBackgroundColor(accent);
        card.setClipToOutline(true);
        card.setOutlineProvider(new ViewOutlineProvider() {
            @Override
            public void getOutline(View v, Outline o) {
                o.setRoundRect(0, 0, v.getWidth(), v.getHeight(), px(RADIUS));
            }
        });
        card.setPivotX(px(WIDTH) / 2f);
        card.setPivotY(px(HEIGHT) / 2f);
        addView(card, new LayoutParams(px(WIDTH), px(HEIGHT)));

        image = new ImageView(c);
        card.addView(image, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));

        shine = new View(c);
        shine.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{0x59FFFFFF, 0x0DFFFFFF, Color.TRANSPARENT}));
        shine.setAlpha(0);
        card.addView(shine, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));

        label = new TextView(c);
        label.setText(title);
        label.setTextColor(Color.WHITE);
        label.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 12);
        label.setSingleLine(true);
        label.setEllipsize(TextUtils.TruncateAt.END);
        label.setGravity(Gravity.CENTER);
        label.setAlpha(0.62f);
        LayoutParams lp = new LayoutParams(px(WIDTH), px(LABEL), Gravity.BOTTOM);
        addView(label, lp);
    }

    static int totalHeight() {
        return HEIGHT + LABEL + 4;
    }

    void setArt(Bitmap art, boolean fill, int accent) {
        setArt(new BitmapDrawable(getResources(), art), fill, accent);
    }

    void setArt(Drawable art, boolean fill, int accent) {
        this.accent = accent;
        if (fill) {
            card.setBackgroundColor(accent);
            image.setPadding(0, 0, 0, 0);
            image.setScaleType(ImageView.ScaleType.CENTER_CROP);
        } else {
            card.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                    new int[]{Art.shade(accent, 1.25f), Art.shade(accent, 0.7f)}));
            int p = px(15);
            image.setPadding(p, p, p, p);
            image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        }
        image.setImageDrawable(art);
        if (isFocused()) onFocused.onFocused(this);
    }

    @Override
    protected void onFocusChanged(boolean gain, int direction, android.graphics.Rect previous) {
        super.onFocusChanged(gain, direction, previous);
        float scale = gain ? FOCUS_SCALE : 1f;
        DecelerateInterpolator ease = new DecelerateInterpolator(1.8f);
        card.animate().scaleX(scale).scaleY(scale).translationZ(gain ? px(14) : 0)
                .setDuration(170).setInterpolator(ease);
        shine.animate().alpha(gain ? 1 : 0).setDuration(170);
        label.animate().alpha(gain ? 1 : 0.62f).translationY(gain ? px(4) : 0)
                .setDuration(170).setInterpolator(ease);
        if (gain) onFocused.onFocused(this);
    }

    private int px(float dp) {
        return Math.round(dp * getResources().getDisplayMetrics().density);
    }
}
