-- [{groupId, rank}]: the places in the stage before that fill this group, in seed order. When set,
-- pool_participant stays empty. Match feeds can hold the same {groupId, rank}.
ALTER TABLE pool ADD COLUMN places TEXT NOT NULL DEFAULT '[]';
