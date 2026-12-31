/* 문서뷰어 — 구형 브라우저(iOS 15 이하 ~ 최신)용 폴리필
   이미 있는 구현은 덮어쓰지 않고, 없을 때만 정의합니다.
   오래된 iOS에서도 읽히도록 ES5 문법(function/var)만 사용합니다.

   이 파일은 두 곳에서 실행됩니다.
   1) index.html의 <script src="polyfills.js"> (메인 스레드, 클래식 스크립트)
   2) vendor/pdf/pdf.worker.min.mjs 맨 위의 import "../../polyfills.js" (PDF worker, 모듈)
   worker에는 window/document가 없으므로 여기서는 전역 객체만 안전하게 다룹니다. */
(function () {
  "use strict";

  var root = typeof globalThis !== "undefined" ? globalThis : (typeof self !== "undefined" ? self : this);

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

  /* ---------- Array/String.prototype.at · Object.hasOwn ---------- */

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

  /* ---------- Array.prototype.findLast · findLastIndex (iOS 15.4+) ---------- */

  if (typeof Array.prototype.findLast !== "function") {
    define(Array.prototype, "findLast", function findLast(predicate, thisArg) {
      if (typeof predicate !== "function") throw new TypeError("predicate is not a function");
      var o = Object(this);
      var len = o.length >>> 0;
      for (var i = len - 1; i >= 0; i--) {
        if (i in o && predicate.call(thisArg, o[i], i, o)) return o[i];
      }
      return undefined;
    });
  }

  if (typeof Array.prototype.findLastIndex !== "function") {
    define(Array.prototype, "findLastIndex", function findLastIndex(predicate, thisArg) {
      if (typeof predicate !== "function") throw new TypeError("predicate is not a function");
      var o = Object(this);
      var len = o.length >>> 0;
      for (var i = len - 1; i >= 0; i--) {
        if (i in o && predicate.call(thisArg, o[i], i, o)) return i;
      }
      return -1;
    });
  }

  /* ---------- Promise.withResolvers (iOS 17.4+) ---------- */

  if (typeof Promise !== "undefined" && typeof Promise.withResolvers !== "function") {
    define(Promise, "withResolvers", function withResolvers() {
      var C = this;
      var resolve, reject;
      var promise = new C(function (res, rej) {
        resolve = res;
        reject = rej;
      });
      return { promise: promise, resolve: resolve, reject: reject };
    });
  }

  /* ---------- URL.parse (iOS 18.0+) ---------- */

  if (typeof URL !== "undefined" && typeof URL.parse !== "function") {
    define(URL, "parse", function parse(url, base) {
      try {
        if (arguments.length > 1 && base !== undefined) return new URL(String(url), String(base));
        return new URL(String(url));
      } catch (_) {
        return null;
      }
    });
  }

  /* ---------- AbortSignal.any (iOS 17.4+) ---------- */
  /* pdf.js 4.10 이상의 확대(TouchManager)·편집기 신호 합치기에서 씁니다. */

  if (root && typeof root.AbortSignal === "function" && typeof root.AbortController === "function" && typeof root.AbortSignal.any !== "function") {
    define(root.AbortSignal, "any", function any(signals) {
      var controller = new root.AbortController();
      var list = setValues(signals);
      var i, sig;
      for (i = 0; i < list.length; i++) {
        if (list[i] && list[i].aborted) {
          try { controller.abort(list[i].reason); } catch (_) { controller.abort(); }
          return controller.signal;
        }
      }
      for (i = 0; i < list.length; i++) {
        sig = list[i];
        if (!sig || typeof sig.addEventListener !== "function") continue;
        (function (s) {
          s.addEventListener("abort", function () {
            try { controller.abort(s.reason); } catch (_) { controller.abort(); }
          }, { once: true });
        })(sig);
      }
      return controller.signal;
    });
  }

  /* ---------- Set.prototype 집합 연산 (iOS 17.0+) ---------- */

  function setValues(setLike) {
    var out = [];
    if (!setLike) return out;
    if (typeof setLike.forEach === "function") {
      setLike.forEach(function (v) {
        out.push(v);
      });
      return out;
    }
    if (typeof setLike.keys === "function") {
      var it = setLike.keys();
      var step = it.next();
      while (!step.done) {
        out.push(step.value);
        step = it.next();
      }
      return out;
    }
    return Array.prototype.slice.call(setLike);
  }

  if (typeof Set !== "undefined" && Set.prototype) {
    if (typeof Set.prototype.union !== "function") {
      define(Set.prototype, "union", function union(other) {
        var out = new Set();
        setValues(this).forEach(function (v) {
          out.add(v);
        });
        setValues(other).forEach(function (v) {
          out.add(v);
        });
        return out;
      });
    }
    if (typeof Set.prototype.intersection !== "function") {
      define(Set.prototype, "intersection", function intersection(other) {
        var out = new Set();
        var has = other && typeof other.has === "function" ? function (v) { return other.has(v); } : function () { return false; };
        setValues(this).forEach(function (v) {
          if (has(v)) out.add(v);
        });
        return out;
      });
    }
    if (typeof Set.prototype.difference !== "function") {
      define(Set.prototype, "difference", function difference(other) {
        var out = new Set();
        var has = other && typeof other.has === "function" ? function (v) { return other.has(v); } : function () { return false; };
        setValues(this).forEach(function (v) {
          if (!has(v)) out.add(v);
        });
        return out;
      });
    }
    if (typeof Set.prototype.symmetricDifference !== "function") {
      define(Set.prototype, "symmetricDifference", function symmetricDifference(other) {
        var out = new Set(this);
        var has = this.has;
        setValues(other).forEach(function (v) {
          if (has.call(out, v)) out.delete(v);
          else out.add(v);
        });
        return out;
      });
    }
    if (typeof Set.prototype.isSubsetOf !== "function") {
      define(Set.prototype, "isSubsetOf", function isSubsetOf(other) {
        var has = other && typeof other.has === "function" ? function (v) { return other.has(v); } : function () { return false; };
        return setValues(this).every(function (v) {
          return has(v);
        });
      });
    }
    if (typeof Set.prototype.isSupersetOf !== "function") {
      define(Set.prototype, "isSupersetOf", function isSupersetOf(other) {
        var self = this;
        return setValues(other).every(function (v) {
          return self.has(v);
        });
      });
    }
    if (typeof Set.prototype.isDisjointFrom !== "function") {
      define(Set.prototype, "isDisjointFrom", function isDisjointFrom(other) {
        var has = other && typeof other.has === "function" ? function (v) { return other.has(v); } : function () { return false; };
        return !setValues(this).some(function (v) {
          return has(v);
        });
      });
    }
  }

  /* ---------- Uint8Array.prototype.toHex · toBase64 (iOS 18.2+) ---------- */

  if (typeof Uint8Array !== "undefined") {
    if (typeof Uint8Array.prototype.toHex !== "function") {
      define(Uint8Array.prototype, "toHex", function toHex() {
        var out = "";
        for (var i = 0; i < this.length; i++) {
          var h = this[i].toString(16);
          out += h.length === 1 ? "0" + h : h;
        }
        return out;
      });
    }
    if (typeof Uint8Array.prototype.toBase64 !== "function" && typeof btoa === "function") {
      define(Uint8Array.prototype, "toBase64", function toBase64() {
        var bin = "";
        var block = 0x8000;
        for (var i = 0; i < this.length; i += block) {
          bin += String.fromCharCode.apply(null, this.subarray(i, i + block));
        }
        return btoa(bin);
      });
    }
  }

  /* ---------- structuredClone (iOS 15.4+) ---------- */

  if (root && typeof root.structuredClone !== "function") {
    var cloneValue = function (value, seen, transfer) {
      if (value === null || typeof value !== "object") return value;
      if (typeof value === "function") throw new TypeError("function cannot be cloned");
      var known = seen.get(value);
      if (known !== undefined) return known;

      var tag = Object.prototype.toString.call(value);
      var out, i, len, buf;

      if (tag === "[object Date]") return new Date(value.getTime());
      if (tag === "[object RegExp]") {
        var flags = typeof value.flags === "string" ? value.flags : (value.global ? "g" : "") + (value.ignoreCase ? "i" : "") + (value.multiline ? "m" : "");
        return new RegExp(value.source, flags);
      }
      if (tag === "[object ArrayBuffer]") {
        if (transfer && transfer.indexOf(value) !== -1) return value;
        out = value.slice(0);
        seen.set(value, out);
        return out;
      }
      if (typeof ArrayBuffer !== "undefined" && typeof ArrayBuffer.isView === "function" && ArrayBuffer.isView(value)) {
        if (tag === "[object DataView]") {
          buf = cloneValue(value.buffer, seen, transfer);
          out = new DataView(buf, value.byteOffset, value.byteLength);
          seen.set(value, out);
          return out;
        }
        buf = cloneValue(value.buffer, seen, transfer);
        out = new value.constructor(buf, value.byteOffset, value.length);
        seen.set(value, out);
        return out;
      }
      if (typeof Map !== "undefined" && tag === "[object Map]") {
        out = new Map();
        seen.set(value, out);
        value.forEach(function (v, k) {
          out.set(cloneValue(k, seen, transfer), cloneValue(v, seen, transfer));
        });
        return out;
      }
      if (typeof Set !== "undefined" && tag === "[object Set]") {
        out = new Set();
        seen.set(value, out);
        value.forEach(function (v) {
          out.add(cloneValue(v, seen, transfer));
        });
        return out;
      }
      if (value instanceof Error) {
        out = new Error(value.message);
        try {
          out.name = value.name;
          out.stack = value.stack;
        } catch (_) {}
        seen.set(value, out);
        return out;
      }
      if (typeof Blob !== "undefined" && value instanceof Blob) return value; // Blob은 불변이라 그대로 공유
      if (typeof ImageData !== "undefined" && tag === "[object ImageData]") {
        return new ImageData(new Uint8ClampedArray(value.data), value.width, value.height);
      }
      if (Array.isArray(value)) {
        out = new Array(value.length);
        seen.set(value, out);
        for (i = 0; i < value.length; i++) {
          if (i in value) out[i] = cloneValue(value[i], seen, transfer);
        }
        return out;
      }
      out = {};
      seen.set(value, out);
      for (var key in value) {
        if (Object.prototype.hasOwnProperty.call(value, key)) {
          out[key] = cloneValue(value[key], seen, transfer);
        }
      }
      return out;
    };

    define(root, "structuredClone", function structuredClone(value, options) {
      var transfer = options && options.transfer ? Array.prototype.slice.call(options.transfer) : null;
      return cloneValue(value, new Map(), transfer);
    });
  }
})();
