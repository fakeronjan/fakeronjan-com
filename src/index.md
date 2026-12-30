---
layout: base.njk
title: FAKE RONJAN!!
---

# Not useless analysis!

<p class="tagline">- Real Ronjan</p>

Welcome to my website! This is home base for a lot of my hobbies: writing, ranking sports teams, ranking video games, and making music. It's been a creative and analytical outlet that has also helped me reclaim my digital presence from big tech platforms. Thanks for visiting!

<div class="site-map">
  <a class="site-map-card" href="/blog/">
    <span class="site-map-title">Blog <span aria-hidden="true">&#9997;&#65039;</span></span>
    <span class="site-map-desc">Whatever's on my mind, from introspective birthday posts to Mario Kart music rankings. Goes back to 2013, including posts from old websites.</span>
  </a>
  <a class="site-map-card" href="/video-games/">
    <span class="site-map-title">Games <span aria-hidden="true">&#127918;</span></span>
    <span class="site-map-desc">My favorite game from every year going back to 1990, and an analysis of my gameplay across Nintendo, PlayStation, Steam, and Xbox going back to 2006.</span>
  </a>
  <a class="site-map-card" href="/sports/">
    <span class="site-map-title">Sports <span aria-hidden="true">&#128202;</span></span>
    <span class="site-map-desc">My algorithm to rate basketball, football, soccer, baseball, and hockey teams. Ratings update daily and have archives going back decades.</span>
  </a>
  <a class="site-map-card" href="/other/">
    <span class="site-map-title">Other Stuff <span aria-hidden="true">&#129514;</span></span>
    <span class="site-map-desc">Other random projects and ideas that don't fit cleanly in another category. A mix of mundane and insane.</span>
  </a>
  <a class="site-map-card" href="https://mariopaintmusicguy.com/" target="_blank" rel="noopener">
    <span class="site-map-title">Mario Paint Music Guy<span class="nav-arrow">&#8599;</span></span>
    <span class="site-map-row">
      <img class="site-map-logo" src="/img/mpmg-avatar.png" alt="" loading="lazy">
      <span class="site-map-desc">As a lifelong musician looking for ways to stay creative, I make music in the SNES game Mario Paint.</span>
    </span>
  </a>
  <a class="site-map-card" href="https://fakebasketball.com/" target="_blank" rel="noopener">
    <span class="site-map-title">Fake Basketball<span class="nav-arrow">&#8599;</span></span>
    <span class="site-map-row">
      <img class="site-map-logo" src="/img/fakebasketball-capsule.png" alt="" loading="lazy">
      <span class="site-map-desc">I vibe coded an old-school computer game where you're the commissioner of a basketball league.</span>
    </span>
  </a>
  <a class="site-map-card" href="https://manjie.org/" target="_blank" rel="noopener">
    <span class="site-map-title">Manjie Scholarship<span class="nav-arrow">&#8599;</span></span>
    <span class="site-map-row">
      <img class="site-map-logo" src="/img/manjie-avatar.jpg" alt="" loading="lazy">
      <span class="site-map-desc">My younger sister and I have run a scholarship since 2010 to honor the memory of our older sister.</span>
    </span>
  </a>
</div>

## About me

<ul class="post-list">
{%- for post in collections.blog | withTag("about-me") %}
{%- if post.data.description %}
  <li>
    <div class="post-list-row">
      <span class="post-list-main">
        <a href="{{ post.url }}">{{ post.data.title }}</a>
        <span class="post-list-desc">&middot;&nbsp;{{ post.data.description }}</span>
      </span>
      <div class="date">{{ post.date | mdy }}</div>
    </div>
  </li>
{%- endif %}
{%- endfor %}
</ul>
