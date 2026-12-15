-- Word can carry list numbering on paragraphs without visible content.
local function empty_numbering_paragraph(block)
  local text = pandoc.utils.stringify(block.content)
  local count = 0
  for token in text:gmatch('%S+') do
    if not token:match('^%d+[.)]$') then
      return nil
    end
    count = count + 1
  end
  if count > 1 then
    for _, inline in ipairs(block.content) do
      if inline.t ~= 'Str' and inline.t ~= 'Space' and inline.t ~= 'SoftBreak' and inline.t ~= 'LineBreak' then
        return nil
      end
    end
    return {}
  end
end

function Para(block)
  return empty_numbering_paragraph(block)
end

function Plain(block)
  return empty_numbering_paragraph(block)
end

function OrderedList(list)
  local items = pandoc.List()
  local first
  for index, item in ipairs(list.content) do
    for _, block in ipairs(item) do
      if (block.t ~= 'Plain' and block.t ~= 'Para') or #block.content > 0 then
        first = first or index
        items:insert(item)
        break
      end
    end
  end
  if not first then
    return {}
  end
  list.start = list.start + first - 1
  list.content = items
  return list
end
