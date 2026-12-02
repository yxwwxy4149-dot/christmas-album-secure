/* 文案配置：页面里的编辑面板会改写这份数据，并保存在浏览器里 */
(function () {
  const KEY = "birthday-tree-copy-v2";

  const DEFAULTS = {
    recipient: "Cassie",
    dateLabel: "DECEMBER 25, 2026",
    titleEn: "Happy Birthday,",
    subtitleEn: "Every light on this tree holds a wish for you.",
    letter: {
      to: "To Cassie,",
      paragraphs: [
        "祝生日快乐 ~",
        "允许一切发生 允许一切如其所是",
        "Be 100% yourself",
      ],
      sign: "————Elsie",
    },
  };

  const saved = localStorage.getItem(KEY);
  const merged = Object.assign({}, DEFAULTS, saved ? JSON.parse(saved) : {});
  merged.letter = Object.assign({}, DEFAULTS.letter, merged.letter || {});

  window.ALBUM_DEFAULTS = DEFAULTS;
  window.ALBUM_CONFIG = merged;
  window.ALBUM_SAVE_COPY = function (next) {
    localStorage.setItem(KEY, JSON.stringify(next));
  };
})();
