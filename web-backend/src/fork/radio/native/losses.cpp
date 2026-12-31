// Fork: the radio losses along one direction, by recommendation ITU-R P.1812 as crc-covlib
// computes it (build.sh compiles this with its source). One call for a whole direction:
// asked for point by point from Python, the threads wait for each other (19 s for what
// takes 0.6 s here, measured 2026-12-31).
#include <vector>

#include "ITURP_1812.h"

namespace {
// Half of the time, half of the places: the usual signal, not the best or the worst case.
constexpr double TIME_PERCENT = 50;
constexpr double PLACES_PERCENT = 50;
// Handhelds, vehicles and most relays hold their antenna upright.
constexpr bool VERTICAL = true;
}  // namespace

// As formula.py declares it (Radio).
struct Radio {
    double latitude;
    double longitude;
    double frequency_ghz;
    double antenna_m;   // above the ground
    double listener_m;  // the same, at the other end
    double refractivity_lapse;  // N-units per km, in the first km of air
    double sea_level_refractivity;  // N-units
};

// The loss (dB, between antennas without gain) from the radio to each point of a direction,
// from `first` on. Per point: its distance (km), its place, the ground and the top of what
// stands on it (metres above the sea).
extern "C" void losses_along(const Radio* radio, int count, int first, const double* distances,
                             const double* latitudes, const double* longitudes,
                             const double* ground, const double* tops, double* losses) {
    ITURP_1812 model;
    // The library takes them as writable, though it doesn't write.
    std::vector<double> d(distances, distances + count);
    std::vector<double> h(ground, ground + count);
    std::vector<double> s(tops, tops + count);
    for (int i = first; i < count; i++) {
        losses[i] = model.BasicTransmissionloss(
            radio->frequency_ghz, TIME_PERCENT, PLACES_PERCENT, radio->latitude, radio->longitude,
            latitudes[i], longitudes[i], radio->antenna_m, radio->listener_m, VERTICAL, i + 1,
            d.data(), h.data(), nullptr, nullptr, s.data(), nullptr, ITURP_1812::AUTO,
            ITURP_1812::AUTO, radio->refractivity_lapse, radio->sea_level_refractivity);
    }
}
