DROP FUNCTION IF EXISTS public.reraise_ticket_issues(TEXT, TEXT, TEXT, BIGINT[], TEXT);

CREATE FUNCTION public.reraise_ticket_issues(
  p_ticket_number TEXT,
  p_employee_id TEXT,
  p_serial TEXT,
  p_issue_ids BIGINT[],
  p_reason TEXT,
  p_window_days INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ticket public.tickets%ROWTYPE;
  v_issue_count INTEGER;
  v_completed_count INTEGER;
  v_issue_labels JSONB;
  v_expired_issues JSONB;
  v_issue_names TEXT;
  v_reraised_at TIMESTAMPTZ;
  v_reraise_count INTEGER;
BEGIN
  IF p_issue_ids IS NULL
     OR cardinality(p_issue_ids) < 1
     OR cardinality(p_issue_ids) > 20
     OR p_reason IS NULL
     OR char_length(btrim(p_reason)) < 5
     OR char_length(btrim(p_reason)) > 500
     OR p_window_days IS NULL
     OR p_window_days < 1 THEN
    RETURN jsonb_build_object('outcome', 'invalid_selection');
  END IF;

  SELECT *
  INTO v_ticket
  FROM public.tickets
  WHERE ticket_number = p_ticket_number
    AND employee_id = p_employee_id
    AND laptop_serial_no = p_serial;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'not_found');
  END IF;

  PERFORM ti.id
  FROM public.ticket_issues AS ti
  WHERE ti.ticket_id = v_ticket.id
    AND ti.id = ANY(p_issue_ids)
  ORDER BY ti.id
  FOR UPDATE OF ti;

  SELECT *
  INTO v_ticket
  FROM public.tickets
  WHERE id = v_ticket.id
    AND ticket_number = p_ticket_number
    AND employee_id = p_employee_id
    AND laptop_serial_no = p_serial
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'not_found');
  END IF;

  SELECT COUNT(*)
  INTO v_issue_count
  FROM public.ticket_issues
  WHERE ticket_id = v_ticket.id
    AND id = ANY(p_issue_ids);

  IF v_issue_count <> cardinality(p_issue_ids) THEN
    RETURN jsonb_build_object('outcome', 'invalid_selection');
  END IF;

  SELECT COUNT(*)
  INTO v_completed_count
  FROM public.ticket_issues
  WHERE ticket_id = v_ticket.id
    AND id = ANY(p_issue_ids)
    AND status = 'completed';

  IF v_completed_count <> v_issue_count THEN
    RETURN jsonb_build_object('outcome', 'issues_not_completed');
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ti.id,
        'categoryLabel', COALESCE(ic.label, 'Other')
      )
      ORDER BY ti.id
    ),
    '[]'::jsonb
  )
  INTO v_expired_issues
  FROM public.ticket_issues AS ti
  LEFT JOIN public.issue_categories AS ic ON ic.id = ti.category_id
  WHERE ti.ticket_id = v_ticket.id
    AND ti.id = ANY(p_issue_ids)
    AND (
      ti.resolved_at IS NULL
      OR ti.resolved_at < NOW() - make_interval(days => p_window_days)
    );

  IF jsonb_array_length(v_expired_issues) > 0 THEN
    RETURN jsonb_build_object(
      'outcome', 'reraise_window_ended',
      'expiredIssues', v_expired_issues
    );
  END IF;

  SELECT jsonb_agg(
    jsonb_build_object(
      'id', ti.id,
      'categoryCode', COALESCE(ic.code, 'other'),
      'categoryLabel', COALESCE(ic.label, 'Other')
    )
    ORDER BY array_position(p_issue_ids, ti.id)
  )
  INTO v_issue_labels
  FROM public.ticket_issues AS ti
  LEFT JOIN public.issue_categories AS ic ON ic.id = ti.category_id
  WHERE ti.ticket_id = v_ticket.id
    AND ti.id = ANY(p_issue_ids);

  SELECT string_agg(issue.value->>'categoryLabel', ', ')
  INTO v_issue_names
  FROM jsonb_array_elements(v_issue_labels) AS issue(value);

  v_reraised_at := NOW();

  UPDATE public.ticket_issues
  SET status = 'pending',
      resolved_at = NULL,
      resolved_by = NULL
  WHERE ticket_id = v_ticket.id
    AND id = ANY(p_issue_ids);

  UPDATE public.tickets
  SET reraise_count = reraise_count + 1,
      last_reraised_at = v_reraised_at,
      last_reraise_reason = btrim(p_reason),
      resolution_email_sent_at = NULL,
      resolution_email_claimed_at = NULL
  WHERE id = v_ticket.id
  RETURNING reraise_count INTO v_reraise_count;

  INSERT INTO public.ticket_reraises (ticket_id, reason, issue_ids, issue_labels, created_at)
  VALUES (v_ticket.id, btrim(p_reason), p_issue_ids, v_issue_labels, v_reraised_at);

  INSERT INTO public.ticket_activity_log (ticket_id, actor_type, actor_name, action, details)
  VALUES (
    v_ticket.id,
    'customer',
    v_ticket.raised_by_name,
    format('Customer reraised "%s": %s', v_issue_names, btrim(p_reason)),
    jsonb_build_object(
      'reason', btrim(p_reason),
      'issueIds', to_jsonb(p_issue_ids),
      'issues', v_issue_labels,
      'reraiseCount', v_reraise_count
    )
  );

  RETURN jsonb_build_object(
    'outcome', 'success',
    'ticketNumber', v_ticket.ticket_number,
    'reraiseCount', v_reraise_count,
    'reraisedAt', v_reraised_at,
    'reraisedIssueCount', v_issue_count,
    'reraisedIssues', v_issue_labels
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reraise_ticket_issues(TEXT, TEXT, TEXT, BIGINT[], TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reraise_ticket_issues(TEXT, TEXT, TEXT, BIGINT[], TEXT, INTEGER)
  TO service_role;
