---
layout: null
sitemap: false
---
window.MICA_SEARCH = [
{% for post in site.posts %}
  {
    "type": "攻略",
    "title": {{ post.title | default: post.name | jsonify }},
    "subtitle": {{ post.subtitle | default: "" | jsonify }},
    "summary": {{ post.description | default: post.excerpt | strip_html | strip_newlines | truncate: 120 | jsonify }},
    "url": {{ post.url | relative_url | jsonify }},
    "keywords": {{ post.category | append: " " | append: post.category_en | append: " " | append: post.subtitle | append: " " | append: post.author | append: " 攻略 战术百科" | jsonify }}
  },
{% endfor %}
{% for wp in site.pages %}{% if wp.layout == "wiki" %}
  {
    "type": "Wiki",
    "title": {{ wp.title | default: wp.name | replace: ".md", "" | jsonify }},
    "subtitle": "",
    "summary": {{ wp.description | default: wp.excerpt | strip_html | strip_newlines | truncate: 120 | jsonify }},
    "url": {{ wp.url | relative_url | jsonify }},
    "keywords": {{ wp.path | append: " wiki 档案 社团" | jsonify }}
  },
{% endif %}{% endfor %}
{% for p in site.html_pages %}{% if p.search_title %}
  {
    "type": "页面",
    "title": {{ p.search_title | jsonify }},
    "subtitle": "",
    "summary": {{ p.search_summary | default: "" | jsonify }},
    "url": {{ p.url | relative_url | jsonify }},
    "keywords": ""
  },
{% endif %}{% endfor %}
];
