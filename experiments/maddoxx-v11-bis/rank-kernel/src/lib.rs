//! Experimental data-oriented kernel for the shared Maddoxx rank tuple.
//!
//! This computes only the exact numeric fields used before the JS state-key tie-break.
//! It does not replace transitions, business discovery, or the search algorithm.

fn rank_one(
    current_points: &[f64],
    target_goals: &[f64],
    tier_offsets: &[usize],
    tier_goals: &[f64],
    state_points: &[f64],
    pending_claims: f64,
    economic_value: f64,
    total_spent: f64,
    depth: f64,
    priority_event: usize,
    criterion: usize,
) -> [f64; 9] {
    let mut tiers = 0.0;
    let mut targets_reached = 0.0;
    let mut events_with_tiers = 0.0;
    let mut priority_tiers = 0.0;
    let mut priority_target = 0.0;

    for event_index in 0..current_points.len() {
        let score = current_points[event_index] + state_points[event_index];
        let start = tier_offsets[event_index];
        let end = tier_offsets[event_index + 1];
        let mut reached = 0.0;
        for goal in &tier_goals[start..end] {
            if *goal <= score {
                reached += 1.0;
            }
        }
        tiers += reached;
        if reached > 0.0 {
            events_with_tiers += 1.0;
        }
        let target = target_goals[event_index];
        let target_is_reached = target >= 0.0 && score >= target;
        if target_is_reached {
            targets_reached += 1.0;
        }
        if event_index == priority_event {
            priority_tiers = reached;
            priority_target = if target_is_reached { 1.0 } else { 0.0 };
        }
    }

    let (first, second, third) = match criterion {
        0 => (priority_target, priority_tiers, targets_reached),
        1 => (events_with_tiers, tiers, targets_reached),
        _ => (tiers, targets_reached, events_with_tiers),
    };
    let (fourth, fifth) = if criterion == 0 { (tiers, events_with_tiers) } else { (0.0, 0.0) };
    [first, second, third, fourth, fifth, -pending_claims,
     economic_value, -total_spent, -depth]
}

/// Input layout (all f64 values): current[E], targets[E], offsets[E+1],
/// tier goals[T], state points[N*E], pending[N], economics[N], spent[N], depth[N].
/// Writes N * 9 rank fields to the pointer supplied by output_ptr.
#[no_mangle]
pub unsafe extern "C" fn maddoxx_rank_batch(
    input_ptr: u32,
    output_ptr: u32,
    state_count: u32,
    event_count: u32,
    tier_count: u32,
    priority_event: u32,
    criterion: u32,
) -> u32 {
    let n = state_count as usize;
    let e = event_count as usize;
    let t = tier_count as usize;
    let input = std::slice::from_raw_parts(input_ptr as *const f64, 2 * e + (e + 1) + t + n * e + 4 * n);
    let output = std::slice::from_raw_parts_mut(output_ptr as *mut f64, n * 9);

    let mut cursor = 0;
    let current_points = &input[cursor..cursor + e];
    cursor += e;
    let target_goals = &input[cursor..cursor + e];
    cursor += e;
    let raw_offsets = &input[cursor..cursor + e + 1];
    cursor += e + 1;
    let offsets: Vec<usize> = raw_offsets.iter().map(|value| *value as usize).collect();
    let tier_goals = &input[cursor..cursor + t];
    cursor += t;
    let state_points = &input[cursor..cursor + n * e];
    cursor += n * e;
    let pending = &input[cursor..cursor + n];
    cursor += n;
    let economics = &input[cursor..cursor + n];
    cursor += n;
    let spent = &input[cursor..cursor + n];
    cursor += n;
    let depth = &input[cursor..cursor + n];

    for state_index in 0..n {
        let start = state_index * e;
        let rank = rank_one(
            current_points, target_goals, &offsets, tier_goals,
            &state_points[start..start + e], pending[state_index], economics[state_index],
            spent[state_index], depth[state_index], priority_event as usize, criterion as usize,
        );
        let out_start = state_index * 9;
        output[out_start..out_start + 9].copy_from_slice(&rank);
    }
    n as u32
}

#[cfg(test)]
mod tests {
    use super::rank_one;

    #[test]
    fn matches_priority_and_balanced_rank_fields() {
        let current = [0.0, 5.0];
        let targets = [10.0, 20.0];
        let offsets = [0, 2, 4];
        let goals = [5.0, 10.0, 10.0, 20.0];
        let points = [10.0, 15.0];
        let priority = rank_one(&current, &targets, &offsets, &goals, &points, 1.0, 3.5, 7.0, 4.0, 0, 0);
        assert_eq!(&priority[0..6], &[1.0, 2.0, 2.0, 4.0, 2.0, -1.0]);
        assert_eq!(&priority[6..], &[3.5, -7.0, -4.0]);
        let balanced = rank_one(&current, &targets, &offsets, &goals, &points, 1.0, 3.5, 7.0, 4.0, 0, 1);
        assert_eq!(&balanced[0..3], &[2.0, 4.0, 2.0]);
    }

    #[test]
    fn ignores_missing_targets_and_empty_event_tier_ranges() {
        let rank = rank_one(&[0.0], &[-1.0], &[0, 0], &[], &[0.0], 0.0, 0.0, 0.0, 0.0, 0, 2);
        assert_eq!(&rank[..5], &[0.0, 0.0, 0.0, 0.0, 0.0]);
    }
}
