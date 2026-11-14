// C ABI for running the Goals model from JavaScript (Emscripten).
//
// Usage from JS (see ../src/loader.ts):
//   lf_reset();
//   lf_set_scalar(name, value, is_int) / lf_set_string(name, value) /
//   lf_set_f64(name, ptr, length) / lf_set_i32(name, ptr, length)      // copies the data
//   lf_run(first_year, final_year)  -> 0 ok, otherwise error code; message via lf_error()
//   lf_output_ptr(name) / lf_output_length(name) / lf_output_rank/dim   // views valid until next lf_reset/lf_run
//
// Mirrors upstream's Python binding (vendor/leapfrog-core/REFERENCE_goals_py_binding.cpp and
// include/leapfrog_py.hpp), with the nanobind types replaced by the shim in ./shim.

#include <emscripten/emscripten.h>

#include <cstring>
#include <memory>
#include <numeric>
#include <string>
#include <vector>

#include "leapfrog.hpp"
#include "generated/py_interface/py_adapters.hpp"

namespace nb = nanobind;
using LF = leapfrog::Leapfrog<leapfrog::Py, double, leapfrog::Goals>;

namespace {

nb::dict g_params;
nb::dict g_outputs;
std::unique_ptr<LF::OutputState> g_state;
std::string g_error;

void clear_outputs() {
  g_outputs.items.clear();
  g_state.reset();
}

}  // namespace

extern "C" {

EMSCRIPTEN_KEEPALIVE void lf_reset() {
  g_params.items.clear();
  clear_outputs();
  g_error.clear();
}

EMSCRIPTEN_KEEPALIVE void lf_set_scalar(const char* name, double value, int is_int) {
  nb::Value& v = g_params[name];
  v = nb::Value();
  v.kind = nb::Value::Kind::Scalar;
  v.scalar = value;
  v.scalar_is_int = is_int != 0;
}

EMSCRIPTEN_KEEPALIVE void lf_set_string(const char* name, const char* value) {
  nb::Value& v = g_params[name];
  v = nb::Value();
  v.kind = nb::Value::Kind::String;
  v.str = value;
}

EMSCRIPTEN_KEEPALIVE void lf_set_f64(const char* name, const double* data, int length) {
  nb::Value& v = g_params[name];
  v = nb::Value();
  v.kind = nb::Value::Kind::F64;
  v.f64.assign(data, data + length);
}

EMSCRIPTEN_KEEPALIVE void lf_set_i32(const char* name, const int32_t* data, int length) {
  nb::Value& v = g_params[name];
  v = nb::Value();
  v.kind = nb::Value::Kind::I32;
  v.i32.assign(data, data + length);
}

EMSCRIPTEN_KEEPALIVE const char* lf_error() { return g_error.c_str(); }

// Runs the model for output years first_year..final_year inclusive. Returns 0 on success,
// 1 for invalid input (std::invalid_argument / runtime_error), 2 for anything else.
EMSCRIPTEN_KEEPALIVE int lf_run(int first_year, int final_year) {
  clear_outputs();
  g_error.clear();
  try {
    if (final_year < first_year) throw std::invalid_argument("final_year must be >= first_year");
    std::vector<int> output_years(final_year - first_year + 1);
    std::iota(output_years.begin(), output_years.end(), first_year);

    const nb::dict& params = g_params;  // const access throws a readable error for missing keys
    const int t_art_start = nb::cast<int>(params["t_ART_start"]);
    const int hts_per_year = nb::cast<int>(params["hts_per_year"]);
    const int proj_start_year = nb::cast<int>(params["projection_start_year"]);
    const auto& period = params["projection_period"];
    if (period.kind != nb::Value::Kind::String)
      throw std::invalid_argument("projection_period must be a string");

    // Validate here as well so bad years give an error instead of out-of-bounds access
    // (the native Python build segfaults in that case).
    if (first_year < proj_start_year)
      throw std::invalid_argument("Output year " + std::to_string(first_year) +
                                  " is before the projection start year " +
                                  std::to_string(proj_start_year));

    const auto opts = leapfrog::get_opts<double>(hts_per_year, t_art_start, period.str,
                                                 proj_start_year, output_years);
    const auto pars = LF::Cfg::get_pars(params, opts);
    g_state = std::make_unique<LF::OutputState>(LF::run_model(pars, opts, output_years));
    LF::Cfg::build_output(0, *g_state, g_outputs, output_years.size());
    return 0;
  } catch (const std::exception& e) {
    g_error = e.what();
    clear_outputs();
    return 1;
  } catch (...) {
    g_error = "Unknown error in the Goals model";
    clear_outputs();
    return 2;
  }
}

static const nb::Value* find_output(const char* name) {
  auto it = g_outputs.items.find(name);
  return it == g_outputs.items.end() ? nullptr : &it->second;
}

EMSCRIPTEN_KEEPALIVE const double* lf_output_ptr(const char* name) {
  auto v = find_output(name);
  return v ? v->out_ptr : nullptr;
}

EMSCRIPTEN_KEEPALIVE int lf_output_rank(const char* name) {
  auto v = find_output(name);
  return v ? static_cast<int>(v->out_dims.size()) : -1;
}

EMSCRIPTEN_KEEPALIVE int lf_output_dim(const char* name, int axis) {
  auto v = find_output(name);
  return v ? static_cast<int>(v->out_dims.at(axis)) : -1;
}

}  // extern "C"
