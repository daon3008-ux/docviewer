/* 문서뷰어 — 구형 iOS Safari(Safari 15.4 이전)용 폴리필
   Array.prototype.at · String.prototype.at · Object.hasOwn 이 없을 때만 정의합니다.
   오래된 iOS에서도 읽히도록 ES5 문법(function/var)만 사용합니다. */
(function () {
  "use strict";

  function toInteger(value) {
    var n = Number(value);
    if (n !== n) return 0; // NaN
    if (n === 0 || n === Infinity || n === -Infinity) return n;
    return (n < 0 ? Math.ceil(n) : Math.floor(n)) || 0;
  }

  function define(target, name, value) {
    try {
      Object.defineProperty(target, name, {
        value: value,
        writable: true,
        configurable: true,
        enumerable: false
      });
    } catch (_) {
      target[name] = value;
    }
  }

  if (typeof Array.prototype.at !== "function") {
    define(Array.prototype, "at", function at(index) {
      var o = Object(this);
      var len = o.length >>> 0;
      var k = toInteger(index);
      if (k < 0) k += len;
      if (k < 0 || k >= len) return undefined;
      return o[k];
    });
  }

  if (typeof String.prototype.at !== "function") {
    define(String.prototype, "at", function at(index) {
      var s = String(this);
      var len = s.length;
      var k = toInteger(index);
      if (k < 0) k += len;
      if (k < 0 || k >= len) return undefined;
      return s.charAt(k);
    });
  }

  if (typeof Object.hasOwn !== "function") {
    define(Object, "hasOwn", function hasOwn(object, property) {
      if (object === null || object === undefined) {
        throw new TypeError("Cannot convert undefined or null to object");
      }
      return Object.prototype.hasOwnProperty.call(Object(object), property);
    });
  }
})();
