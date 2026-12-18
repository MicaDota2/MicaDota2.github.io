# 可选：本地预览（GitHub Pages 兼容环境）
FROM jekyll/jekyll:pages

COPY . /srv/jekyll
WORKDIR /srv/jekyll

EXPOSE 4000
CMD ["jekyll", "serve", "--host", "0.0.0.0"]
