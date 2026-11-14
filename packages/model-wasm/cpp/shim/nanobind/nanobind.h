// Minimal stand-in for nanobind, just enough for leapfrog's generated *Py adapters
// (vendor/leapfrog-core/include/generated/py_interface/py_adapters.hpp) to compile under
// Emscripten. It lets us reuse upstream's parameter-parsing and output-building code unchanged
// instead of hand-writing ~160 parameter mappings. See packages/model-wasm/README.md.
#pragma once

#include <cstddef>
#include <cstdint>
#include <map>
#include <stdexcept>
#include <string>
#include <type_traits>
#include <vector>

namespace nanobind {

using ssize_t = std::ptrdiff_t;

struct numpy {};
struct f_contig {};
template <ssize_t... Dims>
struct shape {};

// A typed, immutable view onto either parameter data (owned by the dict) or output data
// (owned by the model's OutputState, which the caller keeps alive).
template <typename T, typename... Extras>
struct ndarray {
  using value_type = std::remove_const_t<T>;
  const value_type* ptr = nullptr;
  std::size_t length = 0;
  std::vector<std::size_t> dims;

  ndarray() = default;
  ndarray(const value_type* p, std::size_t rank, const std::size_t* d) : ptr(p), dims(d, d + rank) {
    length = 1;
    for (auto x : dims) length *= x;
  }
  ndarray(const value_type* p, std::size_t len) : ptr(p), length(len), dims{len} {}

  value_type* data() const { return const_cast<value_type*>(ptr); }
  std::size_t size() const { return length; }
};

// One entry of a parameter / output dict.
struct Value {
  enum class Kind { None, Scalar, String, F64, I32, Out };
  Kind kind = Kind::None;
  bool scalar_is_int = false;
  double scalar = 0;
  std::string str;
  std::vector<double> f64;
  std::vector<int32_t> i32;
  // Lazily-converted copies, for when the adapter wants the other element type
  // (nanobind converts numpy dtypes implicitly; we mimic that).
  mutable std::vector<double> f64_conv;
  mutable std::vector<int32_t> i32_conv;
  // Output arrays: a view onto memory owned elsewhere.
  const double* out_ptr = nullptr;
  std::vector<std::size_t> out_dims;

  template <typename T, typename... E>
  Value& operator=(const ndarray<T, E...>& a) {
    kind = Kind::Out;
    out_ptr = reinterpret_cast<const double*>(a.ptr);
    out_dims = a.dims;
    return *this;
  }
};

struct dict {
  std::map<std::string, Value> items;
  Value& operator[](const char* key) { return items[key]; }
  const Value& operator[](const char* key) const {
    auto it = items.find(key);
    if (it == items.end()) throw std::invalid_argument(std::string("Missing parameter '") + key + "'");
    return it->second;
  }
};

template <typename>
struct is_ndarray : std::false_type {};
template <typename T, typename... E>
struct is_ndarray<ndarray<T, E...>> : std::true_type {};

template <typename R>
R cast(const Value& v) {
  if constexpr (is_ndarray<R>::value) {
    using T = typename R::value_type;
    if constexpr (std::is_same_v<T, double>) {
      if (v.kind == Value::Kind::F64) return R(v.f64.data(), v.f64.size());
      if (v.kind == Value::Kind::Scalar) return R(&v.scalar, 1);
      if (v.kind == Value::Kind::I32) {
        v.f64_conv.assign(v.i32.begin(), v.i32.end());
        return R(v.f64_conv.data(), v.f64_conv.size());
      }
      throw std::invalid_argument("Parameter is not a float64 array");
    } else {
      static_assert(std::is_same_v<T, int>, "only double and int arrays are supported");
      if (v.kind == Value::Kind::I32) return R(v.i32.data(), v.i32.size());
      if (v.kind == Value::Kind::F64) {
        v.i32_conv.assign(v.f64.begin(), v.f64.end());
        return R(v.i32_conv.data(), v.i32_conv.size());
      }
      throw std::invalid_argument("Parameter is not an int32 array");
    }
  } else {
    static_assert(std::is_arithmetic_v<R>, "only numeric scalars are supported");
    if (v.kind != Value::Kind::Scalar) throw std::invalid_argument("Parameter is not a scalar");
    return static_cast<R>(v.scalar);
  }
}

}  // namespace nanobind
